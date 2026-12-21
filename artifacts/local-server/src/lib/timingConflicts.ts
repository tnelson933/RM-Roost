/**
 * One thing reads at a time, as in the cloud (api-server/src/lib/timingConflicts.ts):
 * a race and a practice session can't run at once, so starting one while the
 * other runs is refused with 409 and the same `code`, and the page asks to end
 * the other one first.
 */
import { getDb } from "../db";

export const PRACTICE_ACTIVE = "practice_active";
export const RACE_ACTIVE = "race_active";

export interface RunningRace { id: number; name: string; eventId: number; eventName: string }

/** The live practice session, if any (this computer holds one club). */
export function activePractice(clubId?: number | null): { id: number; name: string } | null {
  const row = (clubId != null
    ? getDb().prepare("SELECT id, name FROM practice_sessions WHERE status = 'active' AND club_id = ? LIMIT 1").get(clubId)
    : getDb().prepare("SELECT id, name FROM practice_sessions WHERE status = 'active' LIMIT 1").get()) as { id: number; name: string } | undefined;
  return row ?? null;
}

/** Races (motos, event practices and enduro tests) that are running. */
export function runningRaces(clubId?: number | null): RunningRace[] {
  const sql = `SELECT m.id AS id, m.name AS name, e.id AS eventId, e.name AS eventName
    FROM motos m JOIN events e ON e.id = m.event_id
    WHERE m.status = 'in_progress'${clubId != null ? " AND e.club_id = ?" : ""}`;
  const stmt = getDb().prepare(sql);
  return (clubId != null ? stmt.all(clubId) : stmt.all()) as RunningRace[];
}

export function practiceActiveBody(practice: { id: number; name: string }) {
  return {
    code: PRACTICE_ACTIVE,
    practice,
    error: `Practice "${practice.name}" is currently active. End the practice first, then start this race.`,
  };
}

export function raceActiveBody(races: RunningRace[]) {
  const names = races.map(r => `"${r.name}"`).join(", ");
  return {
    code: RACE_ACTIVE,
    races,
    error: `A race is currently active (${names}). Finish the race first, then start this practice.`,
  };
}
