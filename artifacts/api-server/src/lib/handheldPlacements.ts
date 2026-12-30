import { and, eq, gte, inArray, ne, sql } from "drizzle-orm";
import { db, enduroTimeChecksTable, eventReaderAssignmentsTable, eventsTable, motosTable } from "@workspace/db";
import { isOver, raceDays, type RaceDays } from "./raceDays";
import { spotKey } from "./scanSpots";

/** Which races a handheld is on, and where: for the app, Reader Setup and the support assistant. */
export type Placement = { days: RaceDays; eventId: number; eventName: string; eventDate: string; role: string; label: string | null; sequence: number | null; place?: string | null; spot: string };

const ROLE_NAMES: Record<string, string> = {
  start: "Start",
  finish: "Finish",
  split: "Split",
  time_check: "Time check",
};

export function describePlacement(p: Pick<Placement, "role" | "label" | "sequence" | "place">): string {
  const role = ROLE_NAMES[p.role] ?? p.role;
  // The time check's or test's own name: "Section 4 (time check)", "Test 1 (start)".
  if (p.place) return `${p.place} (${role.toLowerCase()})`;
  if (p.label) return `${p.label} (${role.toLowerCase()})`;
  return p.role === "split" && p.sequence ? `Split ${p.sequence}` : role;
}

/** Events that may still be on somewhere in the US: a rough cut, before raceDays() decides. */
export const mayBeOn = () => gte(sql`coalesce(${eventsTable.endDate}, ${eventsTable.date})`, new Date(Date.now() - 86_400_000).toISOString().slice(0, 10));

/** Events with a moto on the track now. */
export async function eventsRunning(eventIds: number[]): Promise<Set<number>> {
  if (eventIds.length === 0) return new Set();
  const rows = await db.select({ id: motosTable.eventId }).from(motosTable).where(and(inArray(motosTable.eventId, eventIds), eq(motosTable.status, "in_progress")));
  return new Set(rows.map(r => r.id));
}

/** Where each reader sits on the Course Map of current and upcoming events. Events whose dates have passed are left out. */
export async function placementsFor(readerIds: number[]): Promise<Map<number, Placement[]>> {
  const map = new Map<number, Placement[]>();
  if (readerIds.length === 0) return map;
  const rows = await db
    .select({
      readerId: eventReaderAssignmentsTable.readerId,
      eventId: eventReaderAssignmentsTable.eventId,
      eventName: eventsTable.name,
      event: eventsTable,
      testName: motosTable.name,
      checkName: enduroTimeChecksTable.name,
      role: eventReaderAssignmentsTable.role,
      label: eventReaderAssignmentsTable.label,
      sequence: eventReaderAssignmentsTable.sequence,
      motoId: eventReaderAssignmentsTable.motoId,
      timeCheckId: eventReaderAssignmentsTable.timeCheckId,
    })
    .from(eventReaderAssignmentsTable)
    .innerJoin(eventsTable, eq(eventReaderAssignmentsTable.eventId, eventsTable.id))
    .leftJoin(motosTable, eq(eventReaderAssignmentsTable.motoId, motosTable.id))
    .leftJoin(enduroTimeChecksTable, eq(eventReaderAssignmentsTable.timeCheckId, enduroTimeChecksTable.id))
    .where(and(
      inArray(eventReaderAssignmentsTable.readerId, readerIds),
      mayBeOn(),
      ne(eventsTable.status, "cancelled"),
    ))
    .orderBy(eventsTable.date);
  const running = await eventsRunning([...new Set(rows.map(r => r.eventId))]);
  for (const r of rows) {
    if (r.readerId == null) continue;
    const days = raceDays(r.event, running.has(r.eventId));
    if (isOver(days)) continue;
    const list = map.get(r.readerId) ?? [];
    const place = r.testName ?? r.checkName ?? null;
    if (!list.some(p => p.eventId === r.eventId && p.spot === spotKey(r) && p.label === r.label)) {
      list.push({ days, eventId: r.eventId, eventName: r.eventName, eventDate: r.event.date, role: r.role, label: r.label, sequence: r.sequence, place, spot: spotKey(r) });
    }
    map.set(r.readerId, list);
  }
  return map;
}
