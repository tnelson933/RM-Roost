import { and, eq, inArray, sql } from "drizzle-orm";
import { clubComputersTable, db, eventsTable, motosTable, refusedReadsTable } from "@workspace/db";
import { decidePush, type PushedCharge } from "@workspace/race-day-engine/race-charge";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Which races a desktop's push may change (race-day-engine raceCharge.ts). The
 * desktop sends `_charge`: who it is, and what it knows about each race it's
 * sending changes for. Desktops from before this send none.
 */
export async function readPushedCharge(tx: Tx, clubId: number, body: unknown, refusedOut: Map<number, { runBy: string | null; runEpoch: number }>) {
  const raw = (body as { _charge?: { computer?: { id?: unknown; name?: unknown }; races?: unknown; practices?: unknown; sentAt?: unknown } } | null)?._charge;
  const computerId = typeof raw?.computer?.id === "string" && /^[\w-]{8,64}$/.test(raw.computer.id) ? raw.computer.id : null;
  const name = typeof raw?.computer?.name === "string" && raw.computer.name.trim() ? raw.computer.name.trim().slice(0, 60) : "desktop";
  const claimsOf = (list: unknown) => {
    const claims = new Map<number, PushedCharge>();
    for (const r of computerId && Array.isArray(list) ? (list as Array<{ id?: unknown; runBy?: unknown; runEpoch?: unknown }>).slice(0, 2_000) : []) {
      const id = Number(r?.id), runEpoch = Number(r?.runEpoch);
      if (id > 0 && Number.isInteger(runEpoch) && runEpoch >= 0) claims.set(id, { runBy: typeof r.runBy === "string" ? r.runBy : null, runEpoch });
    }
    return claims;
  };
  const pushed = claimsOf(raw?.races);
  const sentAt = typeof raw?.sentAt === "string" && !isNaN(Date.parse(raw.sentAt)) ? new Date(raw.sentAt) : null;
  if (computerId) {
    await tx.insert(clubComputersTable).values({ id: computerId, clubId, name })
      .onConflictDoUpdate({ target: [clubComputersTable.clubId, clubComputersTable.id], set: { name, lastSeenAt: new Date() } });
  }

  const b = (body ?? {}) as Record<string, unknown>;
  const ids = new Set<number>(pushed.keys());
  for (const m of (Array.isArray(b.motos) ? b.motos : []) as Array<{ id?: unknown }>) ids.add(Number(m.id));
  for (const table of ["lap_crossings", "race_results", "split_crossings", "moto_race_snapshot"]) {
    for (const row of (Array.isArray(b[table]) ? b[table] : []) as Array<{ moto_id?: unknown }>) ids.add(Number(row.moto_id));
  }
  const wanted = [...ids].filter((id) => Number.isInteger(id) && id > 0);
  // Locked, so a take-over on the website can't slip in halfway.
  const stored = wanted.length === 0 ? [] : await tx.select({ id: motosTable.id, runBy: motosTable.runBy, runEpoch: motosTable.runEpoch, status: motosTable.status })
    .from(motosTable).where(and(inArray(motosTable.id, wanted), inArray(motosTable.eventId, tx.select({ id: eventsTable.id }).from(eventsTable).where(eq(eventsTable.clubId, clubId)))))
    .orderBy(motosTable.id).for("update");
  for (const race of stored) {
    const claim = pushed.get(race.id) ?? null;
    const decision = decidePush(race, claim, computerId);
    if (decision === "refuse") refusedOut.set(race.id, { runBy: race.runBy, runEpoch: race.runEpoch });
    else if (decision === "take_over") await tx.update(motosTable).set({ runBy: claim!.runBy, runEpoch: claim!.runEpoch }).where(eq(motosTable.id, race.id));
  }

  return {
    computerId,
    practices: claimsOf(raw?.practices),
    /** The desktop's clock as it sent this (newest-entry.ts). */
    sentAt,
    refused: (motoId: number) => refusedOut.has(motoId),
    /** A race this push creates: whoever is running it on the desktop is in charge. */
    forNewRace: (localId: number) => {
      const claim = pushed.get(localId);
      return claim && (claim.runBy === null || claim.runBy === computerId) ? { runBy: claim.runBy, runEpoch: claim.runEpoch } : {};
    },
    /** Deleting a race someone else is running (the row is already gone on the desktop). */
    refusesDelete: async (motoId: number) => {
      const [race] = await tx.select({ runBy: motosTable.runBy, runEpoch: motosTable.runEpoch, status: motosTable.status }).from(motosTable).where(eq(motosTable.id, motoId));
      const refuse = !!race && race.runBy !== computerId && (race.runBy !== null || (race.runEpoch > 0 && race.status !== "scheduled"));
      if (refuse) refusedOut.set(motoId, { runBy: race.runBy, runEpoch: race.runEpoch });
      return refuse;
    },
    /** A lap from a computer that isn't in charge: kept with the reads not counted, once. */
    keepRead: async (tag: string, at: Date | null) => {
      if (!at) return;
      await tx.execute(sql`
        INSERT INTO ${refusedReadsTable} (club_id, tag, crossing_time, reason, kind, reader_name)
        SELECT ${clubId}, ${tag}, ${at.toISOString()}::timestamptz, ${`Timed on ${name}, which wasn't running this race.`}, 'other', ${name}
        WHERE NOT EXISTS (SELECT 1 FROM ${refusedReadsTable} WHERE club_id = ${clubId} AND tag = ${tag} AND crossing_time = ${at.toISOString()}::timestamptz)`);
    },
  };
}
