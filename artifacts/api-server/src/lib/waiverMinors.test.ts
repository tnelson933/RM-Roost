/** Online registration: an under-18's waiver has to be signed by a parent or guardian. Needs DATABASE_URL (ids 984000-984999). */
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { pool } from "@workspace/db";
import registrationsRouter from "../routes/registrations";

const ID = 984000, range = [984000, 984999];
const q = (sql: string, args: unknown[] = []) => pool.query(sql, args);
let server: Server, base = "";
async function cleanup() {
  await q("DELETE FROM liability_waiver_signatures WHERE event_id BETWEEN $1 AND $2", range);
  await q("DELETE FROM checkins WHERE event_id BETWEEN $1 AND $2", range);
  await q("DELETE FROM registrations WHERE event_id BETWEEN $1 AND $2", range);
  await q("DELETE FROM riders WHERE club_id BETWEEN $1 AND $2 OR id BETWEEN $1 AND $2", range);
  await q("DELETE FROM events WHERE id BETWEEN $1 AND $2", range);
  await q("DELETE FROM clubs WHERE id BETWEEN $1 AND $2", range);
}
before(async () => {
  await cleanup();
  await q("INSERT INTO clubs (id, name, state) VALUES ($1, 'Waiver Club', 'UT')", [ID]);
  await q("INSERT INTO events (id, club_id, name, date, state, status, race_classes, require_liability_waiver) VALUES ($1, $1, 'Waiver Race', '2030-06-01', 'UT', 'registration_open', ARRAY['Open'], true)", [ID]);
  await q("INSERT INTO riders (id, club_id, first_name, last_name, email, date_of_birth) VALUES ($1, $1, 'Saved', 'Child', 'saved@example.test', '2015-01-01')", [ID]);
  const app = express();
  app.set("trust proxy", true);
  app.use(express.json(), (req, _res, next) => { (req as any).session = {}; (req as any).log = console; next(); }, registrationsRouter);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => { server.close(); await cleanup(); await pool.end(); });

let n = 0;
async function register(rider: { first: string; last: string; email: string; dob: string }, signerType: string) {
  const id = ID + ++n;
  await q("INSERT INTO liability_waiver_signatures (id, club_id, event_id, signer_name, signer_email, consent_to_esign, waiver_content_hash, waiver_snapshot, signer_type, signed_at) VALUES ($1, $2, $2, 'Signer', $3, true, 'h', 'w', $4, now())", [id, ID, rider.email, signerType]);
  const res = await fetch(`${base}/public/events/${ID}/register`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ firstName: rider.first, lastName: rider.last, email: rider.email, dateOfBirth: rider.dob, phone: "801-555-0100", streetAddress: "1 Main", city: "Payson", homeState: "UT", zip: "84651", emergencyContact: "C", emergencyPhone: "801-555-0101", raceClasses: ["Open"], liabilityWaiverSignatureId: id }),
  });
  return { status: res.status, body: (await res.json()) as any };
}

test("a child can't be entered on their own signature; a guardian's works", async () => {
  const child = { first: "New", last: "Child", email: "new@example.test", dob: "2015-01-01" };
  const own = await register(child, "self");
  assert.equal(own.status, 409, JSON.stringify(own.body));
  assert.match(own.body.error, /parent or legal guardian/);
  assert.equal((await q("SELECT count(*)::int AS n FROM registrations WHERE event_id = $1", [ID])).rows[0].n, 0);
  const guardian = await register(child, "guardian");
  assert.equal(guardian.status, 201, JSON.stringify(guardian.body));
});

test("typing an adult birth date over a child's saved one doesn't get around it", async () => {
  const res = await register({ first: "Saved", last: "Child", email: "saved@example.test", dob: "1990-01-01" }, "self");
  assert.equal(res.status, 409, JSON.stringify(res.body));
  assert.match(res.body.error, /birth date on their profile/);
});

test("an adult signs for themselves", async () => {
  const res = await register({ first: "Grown", last: "Up", email: "adult@example.test", dob: "1990-01-01" }, "self");
  assert.equal(res.status, 201, JSON.stringify(res.body));
});
