import { Router } from "express";
import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import { db, eventsTable, lapCrossingsTable, motosTable, refusedReadsTable, ridersTable } from "@workspace/db";
import { cannotAdd, looksMissed, REFUSED_WINDOW_MS, type RaceWindow, type RefusalKind } from "@workspace/race-day-engine/refused-reads";
import { getStaffClubId } from "../middleware/staffClub";
import { scoreMotoPoints } from "../services/scoring/points";
import { addPastCrossing, resolveCrossingRider } from "../services/timing/crossings";
import { buildLeaderboard } from "../services/timing/leaderboard";
import { sseBroadcast } from "../services/timing/liveFeeds";

/** Reads that weren't counted, on the race they belong to (lib/refusedReads.ts keeps them). Same answers on the desktop. */
const router = Router();

const windowOf = (moto: typeof motosTable.$inferSelect): RaceWindow => ({
  type: moto.type,
  startedAt: moto.startedAt ? new Date(moto.startedAt) : null,
  completedAt: moto.completedAt ? new Date(moto.completedAt) : null,
  lineup: (Array.isArray(moto.lineup) ? (moto.lineup as Array<{ riderId?: number }>) : []).map((e) => e?.riderId).filter((id): id is number => typeof id === "number"),
});

/** The race and its club, when the caller may see it. */
async function raceFor(motoId: number, staffClubId: number | null) {
  if (!Number.isInteger(motoId) || motoId <= 0) return null;
  const [row] = await db.select({ moto: motosTable, clubId: eventsTable.clubId }).from(motosTable)
    .innerJoin(eventsTable, eq(motosTable.eventId, eventsTable.id)).where(eq(motosTable.id, motoId));
  return row && (staffClubId === null || row.clubId === staffClubId) ? row : null;
}

const NOT_FOUND = "This race couldn't be found. Refresh the page.";

router.get("/motos/:motoId/refused-reads", async (req, res) => {
  const race = await raceFor(Number(req.params.motoId), getStaffClubId(res));
  if (!race) return res.status(404).json({ error: NOT_FOUND });
  const window = windowOf(race.moto);
  if (!window.startedAt) return res.json({ missed: 0, reads: [] });
  const now = new Date();
  const reads = await db.select().from(refusedReadsTable).where(and(
    eq(refusedReadsTable.clubId, race.clubId), eq(refusedReadsTable.status, "new"),
    gte(refusedReadsTable.crossingTime, new Date(window.startedAt.getTime() - REFUSED_WINDOW_MS)),
    lte(refusedReadsTable.crossingTime, new Date((window.completedAt ?? now).getTime() + REFUSED_WINDOW_MS)),
  )).orderBy(asc(refusedReadsTable.crossingTime)).limit(200);
  if (reads.length === 0) return res.json({ missed: 0, reads: [] });

  const riderOf = new Map<string, number | null>();
  for (const { tag } of reads) if (!riderOf.has(tag)) riderOf.set(tag, await resolveCrossingRider(tag, race.moto.eventId, race.moto.type));
  const riderIds = [...new Set([...riderOf.values()].filter((id): id is number => id != null))];
  const names = new Map((riderIds.length ? await db.select({ id: ridersTable.id, first: ridersTable.firstName, last: ridersTable.lastName }).from(ridersTable).where(inArray(ridersTable.id, riderIds)) : [])
    .map((r) => [r.id, `${r.first} ${r.last}`.trim()]));
  const laps = await db.select({ riderId: lapCrossingsTable.riderId, tag: lapCrossingsTable.rfidNumber, at: lapCrossingsTable.crossingTime }).from(lapCrossingsTable).where(eq(lapCrossingsTable.motoId, race.moto.id));
  const list = reads.map((r) => {
    const riderId = riderOf.get(r.tag) ?? null;
    const kind = r.kind as RefusalKind;
    const at = new Date(r.crossingTime);
    const theirs = laps.filter((l) => (riderId ? l.riderId === riderId : l.tag.toLowerCase() === r.tag.toLowerCase())).map((l) => new Date(l.at));
    return {
      id: r.id, tag: r.tag, riderId, riderName: riderId ? names.get(riderId) ?? null : null, crossingTime: at.toISOString(),
      reason: r.reason, readerName: r.readerName, cannotAdd: cannotAdd(kind, at, window), missed: looksMissed({ kind, at, riderId }, window, theirs, now),
    };
  });
  return res.json({ missed: list.filter((r) => r.missed).length, reads: list });
});

router.post("/motos/:motoId/refused-reads/:id/:action", async (req, res) => {
  const { action } = req.params;
  if (action !== "add" && action !== "dismiss") return res.status(404).json({ error: "This action doesn't exist." });
  const race = await raceFor(Number(req.params.motoId), getStaffClubId(res));
  if (!race) return res.status(404).json({ error: NOT_FOUND });
  const [read] = await db.select().from(refusedReadsTable).where(and(eq(refusedReadsTable.id, Number(req.params.id) || 0), eq(refusedReadsTable.clubId, race.clubId)));
  if (!read) return res.status(404).json({ error: "This read couldn't be found. Refresh the page." });
  const handled = { motoId: race.moto.id, handledBy: ((req.session as any)?.userId as number | undefined) ?? null, handledAt: new Date() };
  // Claimed first, so two people pressing Add at once can't add it twice.
  const claimed = await db.update(refusedReadsTable).set({ status: action === "add" ? "added" : "dismissed", ...handled })
    .where(and(eq(refusedReadsTable.id, read.id), eq(refusedReadsTable.status, "new"))).returning({ id: refusedReadsTable.id });
  if (claimed.length === 0) return res.status(409).json({ error: "Someone already handled this read. Refresh the page." });
  if (action === "dismiss") return res.json({ ok: true });

  const release = () => db.update(refusedReadsTable).set({ status: "new", motoId: null, handledBy: null, handledAt: null }).where(eq(refusedReadsTable.id, read.id));
  const at = new Date(read.crossingTime);
  const problem = cannotAdd(read.kind as RefusalKind, at, windowOf(race.moto));
  if (problem) { await release(); return res.status(409).json({ error: problem }); }
  try {
    const riderId = await resolveCrossingRider(read.tag, race.moto.eventId, race.moto.type);
    const lap = await addPastCrossing({ motoId: race.moto.id, rfidNumber: read.tag, riderId, at, readerName: read.readerName });
    if (!lap) return res.status(409).json({ error: "There's already a lap for this rider at that moment, so nothing was added." });
    if (race.moto.status === "completed") await scoreMotoPoints(race.moto.id).catch(() => {});
    const snapshot = await buildLeaderboard(race.moto.id);
    if (snapshot) sseBroadcast(race.moto.id, { ...snapshot, correction: true });
    return res.json({ ok: true, lapNumber: lap.lapNumber, lapTimeMs: lap.lapTimeMs });
  } catch (err) {
    await release();
    throw err;
  }
});

export default router;
