/**
 * One thing reads at a time: a club can't run a race and a practice session at
 * once (the reader feeds one of them, so the other stops getting laps). Starting
 * one while the other runs is refused with 409 and a `code` the pages use to ask
 * "end the other one and start this?". The desktop's offline server has the same
 * rule (local-server/src/lib/timingConflicts.ts).
 */
import { db, motosTable, eventsTable, practiceSessionsTable } from "@workspace/db";
import { and, eq, ne } from "drizzle-orm";

export const PRACTICE_ACTIVE = "practice_active";
export const RACE_ACTIVE = "race_active";

export interface RunningRace { id: number; name: string; eventId: number; eventName: string }

/** The club's live practice session, if any. */
export async function activePracticeForClub(clubId: number): Promise<{ id: number; name: string } | null> {
  const [row] = await db.select({ id: practiceSessionsTable.id, name: practiceSessionsTable.name })
    .from(practiceSessionsTable)
    .where(and(eq(practiceSessionsTable.clubId, clubId), eq(practiceSessionsTable.status, "active")))
    .limit(1);
  return row ?? null;
}

/** The club's races (motos, event practices and enduro tests) that are running. */
export async function runningRacesForClub(clubId: number, exceptMotoId?: number): Promise<RunningRace[]> {
  return db.select({ id: motosTable.id, name: motosTable.name, eventId: eventsTable.id, eventName: eventsTable.name })
    .from(motosTable)
    .innerJoin(eventsTable, eq(eventsTable.id, motosTable.eventId))
    .where(and(
      eq(eventsTable.clubId, clubId),
      eq(motosTable.status, "in_progress"),
      ...(exceptMotoId ? [ne(motosTable.id, exceptMotoId)] : []),
    ));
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
