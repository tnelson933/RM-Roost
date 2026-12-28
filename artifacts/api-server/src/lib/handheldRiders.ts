import { db } from "@workspace/db";
import {
  checkinsTable,
  registrationsTable,
  rfidAssignmentsTable,
  ridersTable,
  riderTranspondersTable,
  teamMembersTable,
} from "@workspace/db/schema";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { normalizeTag } from "@workspace/race-day-engine/crossings";

export interface HandheldRider {
  id: number;
  /** The rider, or the team at a group race. */
  name: string;
  bib: string | null;
  raceClass: string | null;
  /** Every number that counts as this rider here, lower case. */
  tags: string[];
}

/**
 * An event's riders and their tags, so a handheld can show who it just scanned
 * and who hasn't come through yet, with or without service. Names, bibs and
 * classes only (what live timing already shows): no contact details or ages.
 *
 * A tag goes to one rider, in the order a read is matched (resolveCrossingRider):
 * team, this event's assignment, this event's registration, the rider's profile.
 */
export async function handheldRiders(eventId: number): Promise<HandheldRider[]> {
  const entries = await db.select({
    registrationId: registrationsTable.id,
    riderId: registrationsTable.riderId,
    bib: registrationsTable.bibNumber,
    raceClass: registrationsTable.raceClass,
    teamName: registrationsTable.teamName,
    trackr: registrationsTable.myLapsTransponderNumber,
    firstName: ridersTable.firstName,
    lastName: ridersTable.lastName,
    profileRfid: ridersTable.rfidNumber,
    profileTrackr: ridersTable.mylapsTransponderId,
  })
    .from(registrationsTable)
    .innerJoin(ridersTable, eq(ridersTable.id, registrationsTable.riderId))
    .where(and(eq(registrationsTable.eventId, eventId), ne(registrationsTable.status, "void")))
    .orderBy(asc(registrationsTable.id));
  if (entries.length === 0) return [];

  const riderIds = [...new Set(entries.map(e => e.riderId))];
  const [members, assigned, checkins] = await Promise.all([
    db.select().from(teamMembersTable).where(eq(teamMembersTable.eventId, eventId)).orderBy(asc(teamMembersTable.id)),
    db.select({ riderId: rfidAssignmentsTable.riderId, tag: rfidAssignmentsTable.rfidNumber })
      .from(rfidAssignmentsTable).where(eq(rfidAssignmentsTable.eventId, eventId)).orderBy(asc(rfidAssignmentsTable.id)),
    db.select({ riderId: checkinsTable.riderId, bib: checkinsTable.bibNumber })
      .from(checkinsTable).where(eq(checkinsTable.eventId, eventId)).orderBy(asc(checkinsTable.id)),
  ]);
  const owners = [...new Set([...riderIds, ...members.flatMap(m => m.riderId ? [m.riderId] : [])])];
  const owned = await db.select({ riderId: riderTranspondersTable.riderId, tag: riderTranspondersTable.transponderNumber })
    .from(riderTranspondersTable).where(inArray(riderTranspondersTable.riderId, owners)).orderBy(asc(riderTranspondersTable.id));

  const tagOwner = new Map<string, number>();
  const give = (tag: string | null, riderId: number) => {
    const t = normalizeTag(tag ?? "")?.toLowerCase();
    if (t && !tagOwner.has(t)) tagOwner.set(t, riderId);
  };
  const captain = new Map(entries.map(e => [e.registrationId, e.riderId]));
  for (const m of members) {
    const team = captain.get(m.registrationId);
    if (team === undefined) continue;
    give(m.rfidNumber, team);
    give(m.trackrNumber, team);
    for (const o of owned) if (m.riderId && o.riderId === m.riderId) give(o.tag, team);
  }
  for (const a of assigned) give(a.tag, a.riderId);
  for (const e of entries) give(e.trackr, e.riderId);
  for (const o of owned) if (riderIds.includes(o.riderId)) give(o.tag, o.riderId);
  for (const e of entries) { give(e.profileRfid, e.riderId); give(e.profileTrackr, e.riderId); }

  return riderIds.map((id) => {
    const own = entries.filter(e => e.riderId === id);
    const classes = [...new Set(own.map(e => e.raceClass).filter(Boolean))];
    return {
      id,
      name: own.find(e => e.teamName)?.teamName ?? `${own[0].firstName} ${own[0].lastName}`.trim(),
      bib: checkins.find(c => c.riderId === id && c.bib)?.bib ?? own.find(e => e.bib)?.bib ?? null,
      raceClass: classes.join(", ") || null,
      tags: [...tagOwner].filter(([, owner]) => owner === id).map(([tag]) => tag),
    };
  });
}
