import type { RequestHandler } from "express";
import { and, eq, gt, inArray, isNotNull, or, sql } from "drizzle-orm";
import { clubComputersTable, db, eventsTable, lapCrossingsTable, motosTable, practiceSessionsTable, raceResultsTable } from "@workspace/db";
import { LIVE_PRACTICE_MS, practiceElsewhereMessage, practiceTarget, RACE_RUN_ELSEWHERE, raceTarget, runElsewhereMessage } from "@workspace/race-day-engine/race-charge";
import { getStaffClubId } from "../middleware/staffClub";

/** The website's side of "one computer is in charge of each race" (race-day-engine raceCharge.ts). */

/** For a race the website starts or restarts: the website is in charge from here. */
export const websiteTakesCharge = () => ({ runBy: null, runEpoch: sql`${motosTable.runEpoch} + 1` });

export const websiteTakesPractice = () => ({ runBy: null, runEpoch: sql`${practiceSessionsTable.runEpoch} + 1` });

export class RaceRunElsewhere extends Error {}

/** A read or lap for a race a desktop is timing: kept as not counted, never scored here. */
export function assertRunHere(moto: { runBy: string | null }): void {
  if (moto.runBy !== null) throw new RaceRunElsewhere("This race is being timed by the desktop app, so this read wasn't counted here.");
}

/** The names of the desktops running these races, by race. */
export async function raceRunners(motos: Array<{ id: number; runBy: string | null }>, clubId: number): Promise<Map<number, { name: string; lastSeenAt: string | null }>> {
  const ids = [...new Set(motos.map((m) => m.runBy).filter((id): id is string => id !== null))];
  if (ids.length === 0) return new Map();
  const computers = new Map((await db.select().from(clubComputersTable).where(and(eq(clubComputersTable.clubId, clubId), inArray(clubComputersTable.id, ids)))).map((c) => [c.id, c]));
  return new Map(motos.filter((m) => m.runBy !== null).map((m) => {
    const c = computers.get(m.runBy!);
    return [m.id, { name: c ? `the desktop app (${c.name})` : "the desktop app", lastSeenAt: c?.lastSeenAt.toISOString() ?? null }];
  }));
}

/**
 * The same for a practice. While a desktop runs one, the website can't change it or
 * start another over it; one that has ended is the website's as soon as it's changed here.
 */
export const practiceChargeGuard: RequestHandler = async (req, res, next) => {
  try {
    const target = practiceTarget(req.method, req.path, req.body);
    const staffClub = target ? getStaffClubId(res) : null;
    const clubId = staffClub ?? (res.locals.callerIsSuperAdmin ? Number((req.body as { clubId?: unknown } | null)?.clubId) || null : null);
    if (!target || (staffClub === null && !res.locals.callerIsSuperAdmin)) return next();
    const elsewhere = await db.select().from(practiceSessionsTable).where(and(
      isNotNull(practiceSessionsTable.runBy),
      clubId !== null ? eq(practiceSessionsTable.clubId, clubId) : undefined,
      or(
        target.sessionId !== null ? eq(practiceSessionsTable.id, target.sessionId) : undefined,
        target.starts && clubId !== null ? and(eq(practiceSessionsTable.status, "active"), gt(practiceSessionsTable.startedAt, new Date(Date.now() - LIVE_PRACTICE_MS))) : undefined,
      ) ?? sql`false`,
    ));
    const running = elsewhere.find((s) => s.status === "active");
    if (running) {
      const runner = (await raceRunners([running], running.clubId)).get(running.id)!;
      return void res.status(409).json({ code: RACE_RUN_ELSEWHERE, error: practiceElsewhereMessage(running.name, runner.name), runElsewhere: runner });
    }
    if (elsewhere.length > 0) await db.update(practiceSessionsTable).set(websiteTakesPractice()).where(inArray(practiceSessionsTable.id, elsewhere.map((s) => s.id)));
    next();
  } catch (err) {
    next(err);
  }
};

/**
 * Refuses changes to a race a desktop is running. Once its results are official,
 * the website is in charge again: the first change made here takes over.
 */
export const raceChargeGuard: RequestHandler = async (req, res, next) => {
  try {
    const target = raceTarget(req.method, req.path, req.body);
    const clubId = target ? getStaffClubId(res) : null;
    if (!target || (clubId === null && !res.locals.callerIsSuperAdmin)) return next();
    const which = "motoId" in target ? eq(motosTable.id, target.motoId)
      : "eventId" in target ? eq(motosTable.eventId, target.eventId)
      : "crossingId" in target ? inArray(motosTable.id, db.select({ id: lapCrossingsTable.motoId }).from(lapCrossingsTable).where(eq(lapCrossingsTable.id, target.crossingId)))
      : inArray(motosTable.id, db.select({ id: raceResultsTable.motoId }).from(raceResultsTable).where(eq(raceResultsTable.id, target.resultId)));
    const races = await db.select({ id: motosTable.id, runBy: motosTable.runBy, finalized: motosTable.resultsFinalizedAt, clubId: eventsTable.clubId })
      .from(motosTable).innerJoin(eventsTable, eq(motosTable.eventId, eventsTable.id)).where(and(which, isNotNull(motosTable.runBy)));
    // Another club's race: the route itself refuses it.
    const mine = races.filter((r) => clubId === null || r.clubId === clubId);
    const running = mine.filter((r) => !r.finalized);
    if (running.length > 0) {
      const runner = (await raceRunners(running, running[0].clubId)).get(running[0].id)!;
      return void res.status(409).json({ code: RACE_RUN_ELSEWHERE, error: runElsewhereMessage(runner.name), runElsewhere: runner });
    }
    if (mine.length > 0) await db.update(motosTable).set(websiteTakesCharge()).where(inArray(motosTable.id, mine.map((r) => r.id)));
    next();
  } catch (err) {
    next(err);
  }
};
