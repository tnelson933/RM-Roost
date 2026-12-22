/** Waivers at check-in on the desktop: under-18s need a parent, and a parent's own signature doesn't cover their child. */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import express from "express";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rm-waiver-minors-"));
process.env.SQLITE_FILE = path.join(dir, "test.db");
const { getDb } = await import("../db");
const { initDb } = await import("../db-init");
initDb();
const db = getDb();
const { default: waiversRouter } = await import("./waivers");
const { default: checkinsRouter } = await import("./checkins");
const app = express();
app.use(express.json(), (req, _res, next) => { (req as any).session = { userId: 1 }; next(); }, waiversRouter, checkinsRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
after(() => { server.close(); db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

db.prepare("INSERT INTO clubs (id, name) VALUES (1, 'Club')").run();
db.prepare("INSERT INTO club_settings (club_id, liability_waiver_text) VALUES (1, 'The waiver')").run();
db.prepare("INSERT INTO events (id, club_id, name, date, state, status, require_liability_waiver) VALUES (1, 1, 'Race day', '2026-12-22', 'UT', 'race_day', 1)").run();
for (const [id, name, dob] of [[1, "Pat", "1985-01-01"], [2, "Avery", "2014-01-01"]] as const) {
  db.prepare("INSERT INTO riders (id, first_name, last_name, email, date_of_birth) VALUES (?, ?, 'Rider', 'family@example.test', ?)").run(id, name, dob);
  db.prepare("INSERT INTO registrations (id, event_id, rider_id, race_class, status) VALUES (?, 1, ?, 'Open', 'confirmed')").run(id, id);
}
const sign = async (body: object) => {
  const res = await fetch(`${base}/public/events/1/liability-waiver/sign`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ signerName: "Pat Rider", signerEmail: "family@example.test", consentToEsign: true, ...body }) });
  return { status: res.status, body: (await res.json()) as any };
};
const signed = async () => Object.fromEntries(((await (await fetch(`${base}/events/1/checkins`)).json()) as any[]).map((c) => [c.riderId, [c.isMinor, c.waiverSigned]]));

test("a child needs a parent's signature, even when the parent has signed for themselves", async () => {
  assert.equal((await sign({ registrationId: 1, signerType: "self" })).status, 201);
  assert.deepEqual(await signed(), { 1: [false, true], 2: [true, false] });
  const own = await sign({ registrationId: 2, signerName: "Avery Rider" });
  assert.equal(own.status, 409);
  assert.match(own.body.error, /parent or legal guardian/);
  assert.equal((await sign({ registrationId: 2, signerType: "guardian", minorRiderName: "Avery Rider" })).status, 201);
  assert.deepEqual(await signed(), { 1: [false, true], 2: [true, true] });
});
