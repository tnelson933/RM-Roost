import type { RequestHandler } from "express";
import { LIVE_PRACTICE_MS, practiceElsewhereMessage, practiceTarget, RACE_RUN_ELSEWHERE, raceTarget, runElsewhere, runElsewhereMessage } from "@workspace/race-day-engine/race-charge";
import { getDb } from "../db";

/** The desktop's side of "one computer is in charge of each race" (race-day-engine raceCharge.ts). */

type MotoRow = { id: number; status: string; run_by: string | null; run_epoch: number | null };

export function computerId(): string {
  return (getDb().prepare("SELECT id FROM _computers WHERE is_self = 1").get() as { id: string }).id;
}

/** Who is running this race when it isn't this computer; null when it's ours to change. */
export function raceRunner(moto: MotoRow): { name: string; lastSeenAt: null } | null {
  if (!runElsewhere({ runBy: moto.run_by, runEpoch: moto.run_epoch ?? 0, status: moto.status }, computerId())) return null;
  if (moto.run_by === null) return { name: "the website", lastSeenAt: null };
  const known = getDb().prepare("SELECT name FROM _computers WHERE id = ?").get(moto.run_by) as { name: string } | undefined;
  return { name: known ? `another desktop (${known.name})` : "another desktop", lastSeenAt: null };
}

type PracticeRow = MotoRow & { name: string; started_at: string | null };
const asRace = (p: PracticeRow): MotoRow => ({ ...p, status: p.status === "idle" ? "scheduled" : p.status });

/** Where this practice is being run, when that isn't here. One that has ended is anyone's to change. */
export function practiceRunner(practice: PracticeRow): { name: string; lastSeenAt: null } | null {
  return practice.status === "active" ? raceRunner(asRace(practice)) : null;
}

/** This computer runs the practice from here (or, once it has ended, is the one changing it). */
export function takeOverPractice(id: number): boolean {
  const db = getDb();
  const practice = db.prepare("SELECT * FROM practice_sessions WHERE id = ?").get(id) as PracticeRow | undefined;
  if (!practice) return false;
  if (raceRunner(asRace(practice))) db.prepare("UPDATE practice_sessions SET run_by = ?, run_epoch = COALESCE(run_epoch, 0) + 1 WHERE id = ?").run(computerId(), id);
  return true;
}

/** A practice run somewhere else can't be changed here, or have another started over it. */
export const practiceChargeGuard: RequestHandler = (req, res, next) => {
  const target = practiceTarget(req.method, req.path, req.body);
  if (!target || !(req.session as { userId?: number } | undefined)?.userId) return next();
  const db = getDb();
  const own = target.sessionId !== null ? db.prepare("SELECT * FROM practice_sessions WHERE id = ?").get(target.sessionId) as PracticeRow | undefined : undefined;
  const others = target.starts
    ? db.prepare("SELECT * FROM practice_sessions WHERE status = 'active' AND started_at >= ? AND id IS NOT ?").all(new Date(Date.now() - LIVE_PRACTICE_MS).toISOString(), target.sessionId) as PracticeRow[]
    : [];
  for (const practice of [...(own ? [own] : []), ...others]) {
    const runner = practiceRunner(practice);
    if (runner) return void res.status(409).json({ code: RACE_RUN_ELSEWHERE, error: practiceElsewhereMessage(practice.name, runner.name), runElsewhere: runner });
  }
  if (own) takeOverPractice(own.id);
  next();
};

/** A read for a race someone else is timing: kept as not counted, never scored here. */
export function assertRunHere(moto: MotoRow): void {
  const runner = raceRunner(moto);
  if (runner) throw new Error(`This race is being timed by ${runner.name}, so this read wasn't counted here.`);
}

export const raceChargeGuard: RequestHandler = (req, res, next) => {
  const target = raceTarget(req.method, req.path, req.body);
  if (!target || !(req.session as { userId?: number } | undefined)?.userId) return next();
  const db = getDb();
  const motos = ("motoId" in target ? db.prepare("SELECT * FROM motos WHERE id = ?").all(target.motoId)
    : "eventId" in target ? db.prepare("SELECT * FROM motos WHERE event_id = ? AND results_finalized_at IS NULL").all(target.eventId)
    : "crossingId" in target ? db.prepare("SELECT m.* FROM motos m JOIN lap_crossings c ON c.moto_id = m.id WHERE c.id = ?").all(target.crossingId)
    : db.prepare("SELECT m.* FROM motos m JOIN race_results r ON r.moto_id = m.id WHERE r.id = ?").all(target.resultId)) as MotoRow[];
  for (const moto of motos) {
    const runner = raceRunner(moto);
    if (runner) return void res.status(409).json({ code: RACE_RUN_ELSEWHERE, error: runElsewhereMessage(runner.name), runElsewhere: runner });
  }
  next();
};

/** This computer runs the race from here. The website hears about it on the next sync; the newest take-over wins. */
export function takeOverRace(motoId: number): boolean {
  const db = getDb();
  const moto = db.prepare("SELECT * FROM motos WHERE id = ?").get(motoId) as MotoRow | undefined;
  if (!moto) return false;
  if (raceRunner(moto)) db.prepare("UPDATE motos SET run_by = ?, run_epoch = COALESCE(run_epoch, 0) + 1 WHERE id = ?").run(computerId(), motoId);
  return true;
}
