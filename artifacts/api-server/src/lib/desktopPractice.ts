import { and, eq, inArray } from "drizzle-orm";
import { db, practiceCrossingsTable, practiceSessionsTable, practiceSplitCrossingsTable, ridersTable } from "@workspace/db";
import { decidePush, type PushedCharge } from "@workspace/race-day-engine/race-charge";
import { findPass, renumberPractice } from "@workspace/race-day-engine/practice-laps";
import { practiceCourseFor, resolveTrackId } from "./trackCourse";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Row = Record<string, unknown>;

const toDate = (v: unknown): Date | null => {
  if (v == null || v === "") return null;
  const d = new Date(String(v));
  return isNaN(d.getTime()) ? null : d;
};
const charged = (s: { runBy: string | null; runEpoch: number; status: string }) => ({ runBy: s.runBy, runEpoch: s.runEpoch, status: s.status === "idle" ? "scheduled" : s.status });

/**
 * A desktop's practice sessions, laps and split reads. The session itself (start,
 * end, countdown, name) belongs to the computer running it; laps from any computer
 * are merged in (race-day-engine practiceLaps.ts).
 */
export async function pushPractices(tx: Tx, opts: {
  clubId: number;
  payload: Record<string, unknown>;
  computerId: string | null;
  claims: Map<number, PushedCharge>;
  explicitIdTables: Set<string>;
  skip: (table: string, row: { id?: unknown }, reason: string) => void;
}) {
  const { clubId, payload, computerId, claims, explicitIdTables, skip } = opts;
  const list = (key: string) => (Array.isArray(payload[key]) ? payload[key] : []) as Row[];
  const remaps: Array<{ localId: number; cloudId: number }> = [];
  const refused = new Map<number, { runBy: string | null; runEpoch: number }>();
  const idMap = new Map<number, number>();
  const counts = { practice_sessions: 0, practice_crossings: 0, practice_split_crossings: 0 };
  const byUid = async (uid: string) => (await tx.select().from(practiceSessionsTable)
    .where(and(eq(practiceSessionsTable.clubId, clubId), eq(practiceSessionsTable.syncUid, uid))).for("update"))[0];
  const byId = async (id: number) => (await tx.select().from(practiceSessionsTable).where(eq(practiceSessionsTable.id, id)).for("update"))[0];

  for (const s of list("practice_sessions")) {
    const localId = Number(s.id);
    if (!localId) { skip("practice_sessions", s, "missing id"); continue; }
    const uid = typeof s.sync_uid === "string" && /^[\w-]{16,64}$/.test(s.sync_uid) ? s.sync_uid : null;
    const claim = claims.get(localId) ?? null;
    const atId = await byId(localId);
    // Desktops from before sync_uid know a practice only by its number.
    const existing = uid ? await byUid(uid) : atId;
    if (existing) {
      if (existing.clubId !== clubId) { skip("practice_sessions", s, "session id belongs to another club"); continue; }
      if (existing.id !== localId) { idMap.set(localId, existing.id); remaps.push({ localId, cloudId: existing.id }); }
      counts.practice_sessions++;
      const decision = decidePush(charged(existing), claim, computerId);
      if (decision === "refuse") { refused.set(existing.id, { runBy: existing.runBy, runEpoch: existing.runEpoch }); continue; }
      const set: Partial<typeof practiceSessionsTable.$inferInsert> = {};
      if (decision === "take_over") Object.assign(set, { runBy: claim!.runBy, runEpoch: claim!.runEpoch });
      if (s.status != null) set.status = String(s.status);
      if (s.name != null) set.name = String(s.name);
      if (s.venue_name != null) set.venueName = String(s.venue_name).trim() || null;
      if (s.debounce_ms != null) set.debounceMs = Number(s.debounce_ms);
      if ("duration_ms" in s) set.durationMs = s.duration_ms != null ? Number(s.duration_ms) : null;
      if (s.started_at != null) set.startedAt = toDate(s.started_at);
      if (s.ended_at != null) set.endedAt = toDate(s.ended_at);
      if (Object.keys(set).length > 0) await tx.update(practiceSessionsTable).set(set).where(eq(practiceSessionsTable.id, existing.id));
      continue;
    }
    // New here. Its number may be taken by another laptop's practice or another
    // club's: then it gets a new one, and the desktop is told.
    const trackId = await resolveTrackId(clubId, s.track_id, s.venue_name);
    const [made] = await tx.insert(practiceSessionsTable).values({
      ...(atId ? {} : { id: localId }),
      ...(uid ? { syncUid: uid } : {}),
      ...(claim && (claim.runBy === null || claim.runBy === computerId) ? claim : {}),
      clubId,
      trackId,
      // The library track's course, as when a practice starts on the website.
      course: await practiceCourseFor(trackId),
      name: s.name != null ? String(s.name) : "Practice",
      venueName: s.venue_name != null ? String(s.venue_name).trim() || null : null,
      status: s.status != null ? String(s.status) : "idle",
      debounceMs: s.debounce_ms != null ? Number(s.debounce_ms) : 10000,
      durationMs: s.duration_ms != null ? Number(s.duration_ms) : null,
      startedAt: toDate(s.started_at),
      endedAt: toDate(s.ended_at),
    }).returning({ id: practiceSessionsTable.id });
    if (atId) { idMap.set(localId, made.id); remaps.push({ localId, cloudId: made.id }); }
    else explicitIdTables.add("practice_sessions");
    counts.practice_sessions++;
  }

  // Laps and split reads, a session at a time.
  type Session = { debounceMs: number; passes: Array<{ id: number; tag: string; time: number; lapNumber: number; lapTimeMs: number | null; sent: boolean }>; splits: Array<{ id: number; tag: string; splitSequence: number; time: number; lapNumber: number }> };
  const sessions = new Map<number, Session | null>();
  const load = async (raw: unknown): Promise<[number, Session | null]> => {
    const id = idMap.get(Number(raw)) ?? Number(raw);
    if (!sessions.has(id)) {
      const row = id > 0 ? await byId(id) : undefined;
      sessions.set(id, !row || row.clubId !== clubId ? null : {
        debounceMs: row.debounceMs,
        passes: (await tx.select().from(practiceCrossingsTable).where(eq(practiceCrossingsTable.sessionId, id)))
          .map((c) => ({ id: c.id, tag: c.rfidNumber, time: c.crossingTime.getTime(), lapNumber: c.lapNumber, lapTimeMs: c.lapTimeMs, sent: false })),
        splits: (await tx.select().from(practiceSplitCrossingsTable).where(eq(practiceSplitCrossingsTable.sessionId, id)))
          .map((c) => ({ id: c.id, tag: c.rfidNumber, splitSequence: c.splitSequence, time: c.crossingTime.getTime(), lapNumber: c.lapNumber })),
      });
    }
    return [id, sessions.get(id)!];
  };
  const riderIds = [...new Set([...list("practice_crossings"), ...list("practice_split_crossings")].map((c) => Number(c.rider_id)).filter((n) => Number.isInteger(n) && n > 0))];
  const riders = new Set(riderIds.length === 0 ? [] : (await tx.select({ id: ridersTable.id }).from(ridersTable).where(inArray(ridersTable.id, riderIds))).map((r) => r.id));
  const riderOf = (c: Row) => (riders.has(Number(c.rider_id)) ? Number(c.rider_id) : null);
  const isFree = async (table: typeof practiceCrossingsTable | typeof practiceSplitCrossingsTable, id: number) => id > 0 && (await tx.select({ id: table.id }).from(table).where(eq(table.id, id))).length === 0;
  const changed = new Set<number>();

  for (const c of list("practice_crossings")) {
    const tag = String(c.rfid_number ?? "").trim(), at = toDate(c.crossing_time);
    if (!Number(c.session_id) || !tag || !at) { skip("practice_crossings", c, "missing session_id, rfid_number or crossing_time"); continue; }
    const [sessionId, session] = await load(c.session_id);
    if (!session) { skip("practice_crossings", c, "session not found for this club"); continue; }
    counts.practice_crossings++;
    // Already here, or the same pass read by another computer.
    if (findPass(session.passes, tag, at.getTime(), 0, false) || findPass(session.passes.filter((p) => !p.sent), tag, at.getTime(), session.debounceMs, true)) continue;
    const keepId = await isFree(practiceCrossingsTable, Number(c.id));
    if (keepId) explicitIdTables.add("practice_crossings");
    const [saved] = await tx.insert(practiceCrossingsTable).values({
      ...(keepId ? { id: Number(c.id) } : {}),
      sessionId,
      rfidNumber: tag,
      riderId: riderOf(c),
      riderName: c.rider_name != null ? String(c.rider_name) : null,
      bibNumber: c.bib_number != null ? String(c.bib_number) : null,
      crossingTime: at,
      lapNumber: Number(c.lap_number) || 0,
      lapTimeMs: c.lap_time_ms != null ? Number(c.lap_time_ms) : null,
    }).returning({ id: practiceCrossingsTable.id });
    session.passes.push({ id: saved.id, tag, time: at.getTime(), lapNumber: Number(c.lap_number) || 0, lapTimeMs: c.lap_time_ms != null ? Number(c.lap_time_ms) : null, sent: true });
    changed.add(sessionId);
  }

  for (const c of list("practice_split_crossings")) {
    const tag = String(c.rfid_number ?? "").trim(), at = toDate(c.crossing_time), splitSequence = Number(c.split_sequence);
    if (!Number(c.session_id) || !tag || !at || !Number.isInteger(splitSequence) || splitSequence < 1 || !(Number(c.lap_number) >= 1)) {
      skip("practice_split_crossings", c, "missing session_id, rfid_number, split_sequence, lap_number or crossing_time");
      continue;
    }
    const [sessionId, session] = await load(c.session_id);
    if (!session) { skip("practice_split_crossings", c, "session not found for this club"); continue; }
    counts.practice_split_crossings++;
    // The lap it's on here: another computer's laps may have moved it.
    const lapNumber = session.passes.filter((p) => p.tag.toLowerCase() === tag.toLowerCase() && p.time < at.getTime()).length || Number(c.lap_number);
    const keepId = await isFree(practiceSplitCrossingsTable, Number(c.id));
    const [saved] = await tx.insert(practiceSplitCrossingsTable).values({
      ...(keepId ? { id: Number(c.id) } : {}),
      sessionId,
      readerId: c.reader_id != null ? Number(c.reader_id) || null : null,
      splitSequence,
      label: c.label != null ? String(c.label) : null,
      riderId: riderOf(c),
      rfidNumber: tag,
      lapNumber,
      crossingTime: at,
    }).onConflictDoNothing().returning({ id: practiceSplitCrossingsTable.id });
    if (!saved) continue;
    if (keepId) explicitIdTables.add("practice_split_crossings");
    session.splits.push({ id: saved.id, tag, splitSequence, time: at.getTime(), lapNumber });
  }

  for (const id of changed) {
    const session = sessions.get(id)!;
    const fix = renumberPractice(session.passes, session.splits);
    for (const lap of fix.laps) await tx.update(practiceCrossingsTable).set({ lapNumber: lap.lapNumber, lapTimeMs: lap.lapTimeMs }).where(eq(practiceCrossingsTable.id, lap.id));
    if (fix.repeatedSplits.length > 0) await tx.delete(practiceSplitCrossingsTable).where(inArray(practiceSplitCrossingsTable.id, fix.repeatedSplits));
    // Out of the way first: two of them may be swapping laps.
    for (const split of fix.splits) await tx.update(practiceSplitCrossingsTable).set({ lapNumber: -split.id }).where(eq(practiceSplitCrossingsTable.id, split.id));
    for (const split of fix.splits) await tx.update(practiceSplitCrossingsTable).set({ lapNumber: split.lapNumber }).where(eq(practiceSplitCrossingsTable.id, split.id));
  }

  // Practices deleted on the desktop.
  for (const gone of list("_deleted").filter((d) => d.table === "practice_sessions")) {
    const session = typeof gone.sync_uid === "string" && gone.sync_uid ? await byUid(gone.sync_uid) : await byId(Number(gone.id));
    if (!session || session.clubId !== clubId) continue;
    const claim = Number.isInteger(gone.run_epoch) ? { runBy: typeof gone.run_by === "string" ? gone.run_by : null, runEpoch: Number(gone.run_epoch) } : null;
    if (decidePush(charged(session), claim, computerId) === "refuse") { refused.set(session.id, { runBy: session.runBy, runEpoch: session.runEpoch }); continue; }
    await tx.delete(practiceCrossingsTable).where(eq(practiceCrossingsTable.sessionId, session.id));
    await tx.delete(practiceSplitCrossingsTable).where(eq(practiceSplitCrossingsTable.sessionId, session.id));
    await tx.delete(practiceSessionsTable).where(eq(practiceSessionsTable.id, session.id));
    counts.practice_sessions++;
  }

  return { remaps, refused, counts, changedSessionIds: [...changed] };
}
