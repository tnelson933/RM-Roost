import { and, eq, inArray, sql } from "drizzle-orm";
import { db, enduroCheckpointArrivalsTable, enduroTimeChecksTable, motosTable } from "@workspace/db";

/**
 * The enduro spots a handheld was at when it made a scan, as the RM Handheld app
 * (1.4.2 and newer) sends them with it: "test:12:start,test:12:finish" or "check:5".
 * A scan can arrive hours later, when the handheld has been moved on.
 */
export type EnduroSpot = { role: "start" | "finish"; motoId: number; timeCheckId: null } | { role: "time_check"; motoId: null; timeCheckId: number };

export function spotKey(p: { role: string; motoId: number | null; timeCheckId: number | null }): string {
  if (p.motoId != null) return `test:${p.motoId}:${p.role}`;
  return p.timeCheckId != null ? `check:${p.timeCheckId}` : p.role;
}

export function parseSpots(value: unknown): EnduroSpot[] {
  if (typeof value !== "string") return [];
  return value.slice(0, 2000).split(",").flatMap((key): EnduroSpot[] => {
    const test = /^test:(\d{1,9}):(start|finish)$/.exec(key.trim());
    if (test) return [{ role: test[2] as "start" | "finish", motoId: Number(test[1]), timeCheckId: null }];
    const check = /^check:(\d{1,9})$/.exec(key.trim());
    return check ? [{ role: "time_check", motoId: null, timeCheckId: Number(check[1]) }] : [];
  });
}

/** Only spots that are in this event. */
export async function spotsInEvent(spots: EnduroSpot[], eventId: number): Promise<EnduroSpot[]> {
  const motoIds = spots.flatMap((s) => s.motoId ?? []);
  const checkIds = spots.flatMap((s) => s.timeCheckId ?? []);
  const none: Array<{ id: number }> = [];
  const [motos, checks] = await Promise.all([
    motoIds.length ? db.select({ id: motosTable.id }).from(motosTable).where(and(eq(motosTable.eventId, eventId), eq(motosTable.type, "enduro_test"), inArray(motosTable.id, motoIds))) : none,
    checkIds.length ? db.select({ id: enduroTimeChecksTable.id }).from(enduroTimeChecksTable).where(and(eq(enduroTimeChecksTable.eventId, eventId), inArray(enduroTimeChecksTable.id, checkIds))) : none,
  ]);
  return spots.filter((s) => (s.motoId != null ? motos.some((m) => m.id === s.motoId) : checks.some((c) => c.id === s.timeCheckId)));
}

/**
 * A rider's arrival at a time check. The first scan is the arrival: a rider who
 * waits there is read again, and later scans can also get here first. A time the
 * organizer typed is never changed.
 */
export async function recordHandheldArrival(a: { eventId: number; timeCheckId: number; riderId: number; at: Date }): Promise<boolean> {
  const t = enduroCheckpointArrivalsTable;
  const rows = await db.insert(t)
    .values({ eventId: a.eventId, timeCheckId: a.timeCheckId, riderId: a.riderId, arrivalTime: a.at, recordedBy: "rfid" })
    .onConflictDoUpdate({
      target: [t.timeCheckId, t.riderId],
      set: { arrivalTime: a.at, changedAt: new Date() },
      setWhere: sql`${t.recordedBy} = 'rfid' and excluded.arrival_time < ${t.arrivalTime}`,
    })
    .returning({ riderId: t.riderId });
  return rows.length > 0;
}
