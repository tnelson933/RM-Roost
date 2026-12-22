import assert from "node:assert/strict";
import test from "node:test";
import { clubsTable, db, eventsTable, registrationsTable, ridersTable } from "@workspace/db";
import { eq, inArray } from "drizzle-orm";
import { confirmRegistrationSession } from "../services/registrations/payments";

test("a payment can't mark another club's entries paid", async (t) => {
  if (!process.env.DATABASE_URL) return t.skip("DATABASE_URL not set");
  const clubs = await db.insert(clubsTable).values([{ name: "Pay A", state: "UT" }, { name: "Pay B", state: "UT" }]).returning({ id: clubsTable.id });
  const [rider] = await db.insert(ridersTable).values({ firstName: "Pay", lastName: "Test" }).returning({ id: ridersTable.id });
  const events = await db.insert(eventsTable).values(clubs.map((c) => ({ clubId: c.id, name: "Pay", date: "2026-12-22", state: "UT" }))).returning({ id: eventsTable.id });
  const entry = async (eventId: number) => (await db.insert(registrationsTable).values({ eventId, riderId: rider.id, raceClass: "Open", status: "pending", paymentStatus: "unpaid" }).returning({ id: registrationsTable.id }))[0].id;
  try {
    const mine = await entry(events[0].id), mine2 = await entry(events[0].id), theirs = await entry(events[1].id);
    const pay = (ids: number[]) => confirmRegistrationSession({ id: `cs_test_${ids.join("_")}`, payment_status: "paid", amount_total: 100, metadata: { registrationIds: ids.join(","), type: "registration" } });
    const status = async (id: number) => (await db.select({ s: registrationsTable.paymentStatus }).from(registrationsTable).where(eq(registrationsTable.id, id)))[0].s;
    assert.deepEqual(await pay([mine, theirs]), []);
    assert.deepEqual([await status(mine), await status(theirs)], ["unpaid", "unpaid"]);
    // A rider's own entries at one event still go through together.
    assert.equal((await pay([mine, mine2])).length, 2);
    assert.deepEqual([await status(mine), await status(mine2), await status(theirs)], ["paid", "paid", "unpaid"]);
  } finally {
    const { sql } = await import("drizzle-orm");
    const ids = events.map((e) => e.id);
    await db.execute(sql`DELETE FROM checkins WHERE event_id IN (${ids[0]}, ${ids[1]})`);
    await db.delete(registrationsTable).where(inArray(registrationsTable.eventId, ids));
    await db.delete(eventsTable).where(inArray(eventsTable.id, ids));
    await db.delete(ridersTable).where(eq(ridersTable.id, rider.id));
    await db.delete(clubsTable).where(inArray(clubsTable.id, clubs.map((c) => c.id)));
  }
});
