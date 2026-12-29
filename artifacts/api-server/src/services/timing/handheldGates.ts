import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
import { pickEnduroGate } from "@workspace/api-zod";
import { isBurstDuplicate } from "@workspace/race-day-engine/crossings";
import { db, eventReaderAssignmentsTable, lapCrossingsTable, motosTable, refusedReadsTable } from "@workspace/db";
import { effectiveCrossingTime } from "../../lib/crossingTimestamp";
import { parseSpots, spotsInEvent } from "../../lib/scanSpots";
import { scoreMotoPoints } from "../scoring/points";
import { EnduroCrossingRejected, processCrossing, resolveCrossingRider } from "./crossings";

/**
 * Handhelds at an enduro test's start and finish. Runs pair up in the order they
 * are stored, but a handheld with no service sends late: a finish can arrive before
 * its start, or after the test was finished. A scan whose partner isn't here yet
 * waits (refused_reads with event_id and reader_id) and is recorded, at its own
 * time, as soon as the partner arrives. Until then the organizer sees it on the
 * test's card. Official results never change by themselves.
 */
export type GateScan = { eventId: number; clubId: number; readerId: number; readerName: string | null; rfidNumber: string; riderId: number; at: Date; /** Where the handheld was then, when its app says (lib/scanSpots.ts). */ spots?: string | null };
type Gate = { motoId: number; role: "start" | "finish" };
type Test = typeof motosTable.$inferSelect;
type Outcome =
  | { kind: "recorded"; message: string; motoId: number; late: boolean }
  | { kind: "waits"; reason: string }
  | { kind: "repeat" }
  | { kind: "refused"; message: string };

const SAME_SCAN_MS = 1_000;

// One rider's scans are handled one at a time: a start and a finish from two
// handhelds coming back into service together must see each other.
const riderLocks = new Map<string, Promise<unknown>>();
async function inTurn<T>(eventId: number, riderId: number, fn: () => Promise<T>): Promise<T> {
  const key = `${eventId}:${riderId}`;
  const run = (riderLocks.get(key) ?? Promise.resolve()).catch(() => {}).then(fn);
  riderLocks.set(key, run);
  try { return await run; } finally { if (riderLocks.get(key) === run) riderLocks.delete(key); }
}

/** The test ends this scan was made at. Without that (an older app), where the handheld is now. */
async function gatesOf(eventId: number, readerId: number, spots: string | null | undefined): Promise<Gate[]> {
  const then = parseSpots(spots);
  if (then.length > 0) return (await spotsInEvent(then, eventId)).flatMap((s) => (s.motoId != null ? [{ motoId: s.motoId, role: s.role }] : []));
  const rows = await db.select({ motoId: eventReaderAssignmentsTable.motoId, role: eventReaderAssignmentsTable.role }).from(eventReaderAssignmentsTable)
    .where(and(eq(eventReaderAssignmentsTable.eventId, eventId), eq(eventReaderAssignmentsTable.readerId, readerId), isNotNull(eventReaderAssignmentsTable.motoId)));
  return rows.filter((r): r is Gate => r.motoId != null && (r.role === "start" || r.role === "finish"));
}

/** A handheld out of service can bring starts from a little before the first one RM Roost got. */
const BEFORE_START_MS = 30 * 60_000;

/**
 * Was this scan made for an earlier test, or before this one was on at all (tags
 * tried out in the morning)? One handheld often works several tests in a row, and
 * scans of a tag that gets its rider later all arrive at once.
 */
function beforeTest(test: Test, at: number, tests: Test[]): boolean {
  if (!test.startedAt || at >= test.startedAt.getTime()) return false;
  if (at < test.startedAt.getTime() - BEFORE_START_MS) return true;
  return tests.some((t) => t.id !== test.id && t.startedAt && t.startedAt.getTime() <= at && (!t.completedAt || at <= t.completedAt.getTime()));
}

async function tryScan(scan: GateScan): Promise<Outcome> {
  const gates = await gatesOf(scan.eventId, scan.readerId, scan.spots);
  if (gates.length === 0) return { kind: "refused", message: "This scanner isn't at a test's start or finish any more." };
  const ids = [...new Set(gates.map((g) => g.motoId))];
  const all = await db.select().from(motosTable).where(inArray(motosTable.id, ids));
  const motos = all.filter((m) => !beforeTest(m, scan.at.getTime(), all));
  if (motos.length === 0) return { kind: "refused", message: "This scan is from before the test started." };
  const crossings = await db.select().from(lapCrossingsTable).where(and(inArray(lapCrossingsTable.motoId, ids), eq(lapCrossingsTable.riderId, scan.riderId))).orderBy(asc(lapCrossingsTable.id));
  const at = scan.at.getTime();
  const timesOn = (motoId: number) => crossings.filter((c) => c.motoId === motoId).map((c) => effectiveCrossingTime(c));
  if (crossings.some((c) => Math.abs(effectiveCrossingTime(c).getTime() - at) < SAME_SCAN_MS)) return { kind: "repeat" };

  // A test finished since still takes scans made while it was open.
  const late = (m: (typeof motos)[number]) => m.status === "completed" && !!m.completedAt && at <= m.completedAt.getTime();
  const tests = motos.map((m) => ({
    motoId: m.id, name: m.name, motoNumber: m.motoNumber ?? 0, requiredRuns: Math.max(1, m.lapCount ?? 1),
    status: late(m) ? "in_progress" : m.status, crossings: timesOn(m.id).length,
  }));
  // A scan only follows what the rider did before it: never closes a later start, or opens a run in the past.
  const follows = tests.filter((t) => { return timesOn(t.motoId).every((time) => time.getTime() < at); });
  // A run left open on a test that has closed can't be finished any more, and mustn't keep the rider off the next test.
  const running = follows.filter((t) => t.status !== "completed");
  const among = running.length > 0 ? running : follows;
  const picked = pickEnduroGate(gates.filter((g) => among.some((t) => t.motoId === g.motoId)), among);
  if ("error" in picked) {
    const unfinished = tests.filter((t) => t.status !== "completed" && t.crossings < t.requiredRuns * 2);
    if (unfinished.length === 0) return { kind: "refused", message: picked.error };
    const onCourse = unfinished.find((t) => t.crossings % 2 === 1 && gates.some((g) => g.motoId === t.motoId && g.role === "start"));
    // At both ends of a test, nobody can tell which of the two is missing.
    const bothEnds = unfinished.every((t) => ["start", "finish"].every((role) => gates.some((g) => g.motoId === t.motoId && g.role === role)));
    return { kind: "waits", reason: onCourse ? `Waiting for this rider's finish scan on ${onCourse.name}` : `Waiting for this rider's ${bothEnds ? "start or finish" : "start"} scan on ${unfinished.map((t) => t.name).join(", ")}` };
  }
  const moto = motos.find((m) => m.id === picked.motoId)!;
  if (isBurstDuplicate(scan.at, timesOn(moto.id))) return { kind: "repeat" };
  if (late(moto) && moto.resultsFinalizedAt) return { kind: "refused", message: `${moto.name} results are official. The organizer can reopen them and enter this run by hand.` };
  try {
    const result = await processCrossing({
      rfidNumber: scan.rfidNumber, motoId: moto.id, crossingTime: scan.at, readerId: `reader:${scan.readerId}`, enduroRole: picked.role, scannedWhileOpen: true,
    });
    if (result.debounced) return { kind: "repeat" };
    return { kind: "recorded", message: `Rider ${picked.role === "start" ? "started" : "finished"} on ${moto.name}`, motoId: moto.id, late: late(moto) };
  } catch (err) {
    if (err instanceof EnduroCrossingRejected) return { kind: "refused", message: err.message };
    throw err;
  }
}

const waitingFor = (eventId: number) => and(eq(refusedReadsTable.eventId, eventId), eq(refusedReadsTable.status, "new"), isNotNull(refusedReadsTable.readerId));

/** Records the rider's waiting scans that now have their partner, oldest first. */
async function recordWaiting(eventId: number, riderId: number, finishedTests: Set<number>): Promise<void> {
  const rows = await db.select().from(refusedReadsTable).where(waitingFor(eventId)).orderBy(asc(refusedReadsTable.crossingTime), asc(refusedReadsTable.id));
  const theirs: typeof rows = [];
  const riderOf = new Map<string, number | null>();
  for (const row of rows) {
    if (!riderOf.has(row.tag)) riderOf.set(row.tag, await resolveCrossingRider(row.tag, eventId, "enduro_test"));
    if (riderOf.get(row.tag) === riderId) theirs.push(row);
  }
  for (let i = 0; i < theirs.length;) {
    const row = theirs[i];
    const done = await tryScan({ eventId, clubId: row.clubId, readerId: row.readerId!, readerName: row.readerName, rfidNumber: row.tag, riderId, at: new Date(row.crossingTime), spots: row.spots });
    if (done.kind === "waits" || done.kind === "refused") { i++; continue; }
    await db.update(refusedReadsTable).set({ status: done.kind === "recorded" ? "added" : "dismissed", motoId: done.kind === "recorded" ? done.motoId : null, handledAt: new Date() }).where(eq(refusedReadsTable.id, row.id));
    if (done.kind === "recorded" && done.late) finishedTests.add(done.motoId);
    theirs.splice(i, 1);
    if (done.kind === "recorded") i = 0; // it may be what an earlier one was waiting for
  }
  while (await recordEarlierRun(eventId, riderId, theirs, finishedTests));
}

/**
 * A whole run from before the rider's last scan. Their tag wasn't known then, or
 * both handhelds had no service, and they have been scanned again since. Runs pair
 * in the order they are stored, so the start and finish go in together, and only
 * while the rider isn't out on that test.
 */
async function recordEarlierRun(eventId: number, riderId: number, waiting: Array<typeof refusedReadsTable.$inferSelect>, finishedTests: Set<number>): Promise<boolean> {
  const scans = [];
  for (const row of waiting) scans.push({ row, at: new Date(row.crossingTime), gates: await gatesOf(eventId, row.readerId!, row.spots) });
  scans.sort((a, b) => a.at.getTime() - b.at.getTime() || a.row.id - b.row.id);
  const motoIds = [...new Set(scans.flatMap((s) => s.gates.map((g) => g.motoId)))];
  if (motoIds.length === 0) return false;
  const motos = await db.select().from(motosTable).where(inArray(motosTable.id, motoIds)).orderBy(asc(motosTable.motoNumber), asc(motosTable.id));
  for (const moto of motos) {
    const stored = await db.select().from(lapCrossingsTable).where(and(eq(lapCrossingsTable.motoId, moto.id), eq(lapCrossingsTable.riderId, riderId))).orderBy(asc(lapCrossingsTable.id));
    if (stored.length === 0 || stored.length % 2 === 1 || stored.length >= Math.max(1, moto.lapCount ?? 1) * 2) continue;
    const times = stored.map((c) => effectiveCrossingTime(c).getTime());
    const here = scans.filter((s) => s.gates.some((g) => g.motoId === moto.id));
    for (let i = 0; i + 1 < here.length; i++) {
      const [start, finish] = [here[i], here[i + 1]];
      const has = (s: (typeof here)[number], role: Gate["role"]) => s.gates.some((g) => g.motoId === moto.id && g.role === role);
      const [from, to] = [start.at.getTime(), finish.at.getTime()];
      if (!has(start, "start") || !has(finish, "finish") || isBurstDuplicate(finish.at, [start.at])) continue;
      if ([start.at, finish.at].some((at) => isBurstDuplicate(at, times.map((t) => new Date(t))))) continue;
      // Not across, or inside, a run they already have.
      if (times.some((t) => t >= from && t <= to)) continue;
      if (times.some((t, k) => k % 2 === 0 && t < from && times[k + 1] > to)) continue;
      if (beforeTest(moto, from, motos)) continue;
      const finished = moto.status === "completed";
      if (finished && (moto.resultsFinalizedAt || !moto.completedAt || to > moto.completedAt.getTime())) continue;
      for (const [scan, enduroRole] of [[start, "start"], [finish, "finish"]] as const) {
        // Repeats are ruled out above. The usual check calls anything before the last scan a repeat.
        const { crossing } = await processCrossing({ rfidNumber: scan.row.tag, motoId: moto.id, crossingTime: scan.at, readerId: `reader:${scan.row.readerId}`, enduroRole, scannedWhileOpen: true, bypassDebounce: true });
        if (!crossing) return false;
        await db.update(refusedReadsTable).set({ status: "added", motoId: moto.id, handledAt: new Date() }).where(eq(refusedReadsTable.id, scan.row.id));
        waiting.splice(waiting.indexOf(scan.row), 1);
      }
      if (finished) finishedTests.add(moto.id);
      return true;
    }
  }
  return false;
}

async function rescorePoints(finishedTests: Set<number>) {
  for (const id of finishedTests) await scoreMotoPoints(id).catch(() => {});
}

export function recordHandheldGateScan(scan: GateScan): Promise<{ ok: boolean; message: string }> {
  return inTurn(scan.eventId, scan.riderId, async () => {
    const done = await tryScan(scan);
    if (done.kind === "repeat") return { ok: true, message: "Duplicate read ignored" };
    if (done.kind === "refused") return { ok: false, message: done.message };
    if (done.kind === "waits") {
      const same = await db.select({ at: refusedReadsTable.crossingTime }).from(refusedReadsTable)
        .where(and(waitingFor(scan.eventId), eq(refusedReadsTable.readerId, scan.readerId), eq(refusedReadsTable.tag, scan.rfidNumber)));
      if (!isBurstDuplicate(scan.at, same.map((r) => new Date(r.at)))) {
        await db.insert(refusedReadsTable).values({ clubId: scan.clubId, tag: scan.rfidNumber, crossingTime: scan.at, reason: done.reason, kind: "other", readerName: scan.readerName, eventId: scan.eventId, readerId: scan.readerId, spots: scan.spots ?? null });
      }
    }
    const finishedTests = new Set(done.kind === "recorded" && done.late ? [done.motoId] : []);
    await recordWaiting(scan.eventId, scan.riderId, finishedTests);
    await rescorePoints(finishedTests);
    return { ok: true, message: done.kind === "waits" ? done.reason : done.message };
  });
}

/** Another kind of reader recorded this rider's start or finish: a handheld scan may have been waiting for it. */
export function recordWaitingHandheldScans(eventId: number, riderId: number): Promise<void> {
  return inTurn(eventId, riderId, async () => {
    const finishedTests = new Set<number>();
    await recordWaiting(eventId, riderId, finishedTests);
    await rescorePoints(finishedTests);
  });
}
