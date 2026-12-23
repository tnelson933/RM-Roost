/** Classes typed on an event are saved to the club; the state is required, the city isn't (same rules as the website). */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import express from "express";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rm-event-classes-"));
process.env.SQLITE_FILE = path.join(dir, "test.db");

const { getDb } = await import("../db");
const { initDb } = await import("../db-init");
initDb();
const db = getDb();
const { default: eventsRouter } = await import("./events");

const app = express();
app.use(express.json());
app.use((req, _res, next) => { (req as any).session = { userId: 1 }; next(); });
app.use(eventsRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

after(() => {
  server.close();
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const date = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
db.prepare("INSERT INTO clubs (id, name) VALUES (1, 'Club')").run();
db.prepare("INSERT INTO events (id, club_id, name, date, state, status) VALUES (1, 1, 'Race', ?, 'UT', 'draft'), (2, 1, 'Draft', ?, 'TBD', 'draft')").run(date, date);
const patch = async (id: number, body: unknown) => {
  const res = await fetch(`${base}/events/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() as any };
};
const saved = () => {
  const row = db.prepare("SELECT default_classes AS c FROM club_settings WHERE id = 1").get() as { c: string } | undefined;
  return (JSON.parse(row?.c ?? "[]") as { name: string }[]).map(c => c.name);
};

test("a club with no saved classes keeps the ones typed on an event", async () => {
  assert.deepEqual(saved(), []);
  assert.equal((await patch(1, { raceClasses: ["250 Novice"] })).status, 200);
  assert.deepEqual(saved(), ["250 Novice"]);
  assert.equal((await patch(1, { raceClasses: ["250 Novice", "Vet"] })).status, 200);
  assert.deepEqual(saved(), ["250 Novice", "Vet"]);
});

test("the state is required out of draft; the city can be blank", async () => {
  const refused = await patch(2, { status: "race_day" });
  assert.equal(refused.status, 400);
  assert.match(refused.body.error, /state/);
  assert.equal((await patch(2, { status: "race_day", state: "UT", location: "", trackLat: 39.7, trackLng: -110.5 })).status, 200);
  assert.equal((await patch(2, { state: "" })).status, 400);
});

test("a typed track goes in the Track Library, and staff can't change the club's lists", async () => {
  const tracks = () => (db.prepare("SELECT name, city, state FROM tracks WHERE club_id = 1 ORDER BY id").all() as any[]).map(t => ({ ...t }));
  assert.equal((await patch(1, { trackName: "Dry Lake" })).status, 200);
  assert.deepEqual(tracks(), [{ name: "Dry Lake", city: null, state: "UT" }]);
  assert.ok((db.prepare("SELECT track_id AS t FROM events WHERE id = 1").get() as any).t);
  // Saved again under the same name, or with another case: no second copy.
  await patch(1, { trackName: "Dry Lake" });
  await patch(2, { trackName: "dry lake" });
  assert.equal(tracks().length, 1);
  db.prepare("INSERT OR REPLACE INTO users (id, club_id, email, password_hash, name, role) VALUES (1, 1, 'staff@local.test', 'x', 'S', 'staff')").run();
  await patch(1, { trackName: "Staff Track", raceClasses: ["Staff Class"] });
  assert.equal(tracks().length, 1);
  assert.ok(!saved().includes("Staff Class"));
});
