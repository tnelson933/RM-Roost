/** Reads that weren't counted are kept, and can be added as a lap at the time they were read. */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import express from "express";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rm-refused-reads-"));
process.env.SQLITE_FILE = path.join(dir, "test.db");
const { getDb } = await import("../db");
const { initDb } = await import("../db-init");
initDb();
const db = getDb();
const { default: timingRouter } = await import("./timing");
const { default: refusedReadsRouter, captureRefusedReads } = await import("./refused-reads");

let signedIn = true;
const app = express();
app.use(express.json());
app.use((req, _res, next) => { (req as any).session = signedIn ? { userId: 1 } : {}; next(); });
app.use(captureRefusedReads);
app.use(refusedReadsRouter);
app.use(timingRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
after(() => { server.close(); db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const start = Date.now() - 10 * 60_000;
const at = (s: number) => new Date(start + s * 1000).toISOString();
db.prepare("INSERT INTO clubs (id, name) VALUES (1, 'Club')").run();
db.prepare("INSERT INTO events (id, club_id, name, date, state, status) VALUES (1, 1, 'Race day', '2026-12-22', 'UT', 'race_day')").run();
db.prepare("INSERT INTO motos (id, event_id, name, type, race_class, moto_number, status, started_at, lineup) VALUES (1, 1, 'Moto 1', 'moto', 'Open', 1, 'in_progress', ?, ?)").run(at(0), JSON.stringify([{ riderId: 1 }, { riderId: 2 }]));
for (const r of [1, 2, 3]) {
  db.prepare("INSERT INTO riders (id, first_name, last_name) VALUES (?, ?, 'Rider')").run(r, `R${r}`);
  db.prepare("INSERT INTO rfid_assignments (event_id, rider_id, rfid_number) VALUES (1, ?, ?)").run(r, `E2000017221101441890ABC${r}`);
}
const call = async (method: string, p: string, body?: unknown) => {
  const res = await fetch(base + p, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => null) as any };
};
const read = (rider: number, s: number) => call("POST", "/timing/active/crossing", { rfidNumber: `E2000017221101441890ABC${rider}`, crossingTime: at(s) });
const list = async () => (await call("GET", "/motos/1/refused-reads")).body;
const laps = (rider: number) => (db.prepare("SELECT lap_number, lap_time_ms FROM lap_crossings WHERE moto_id = 1 AND rider_id = ? ORDER BY crossing_time").all(rider) as any[]).map((l) => [l.lap_number, l.lap_time_ms]);

test("a late read is listed on its race and goes in at the time it was read", async () => {
  assert.equal((await read(1, 60)).status, 200);
  assert.equal((await read(1, 180)).status, 200);
  assert.deepEqual(await list(), { missed: 0, reads: [] });
  db.prepare("UPDATE motos SET status = 'completed', completed_at = ? WHERE id = 1").run(at(240));

  assert.equal((await read(1, 120)).status, 409);
  assert.equal((await read(3, 130)).status, 409);
  const { missed, reads } = await list();
  assert.equal(missed, 1);
  assert.deepEqual(reads.map((r: any) => [r.riderName, r.missed]), [["R1 Rider", true], ["R3 Rider", false]]);

  const added = await call("POST", `/motos/1/refused-reads/${reads[0].id}/add`);
  assert.equal(added.status, 200, JSON.stringify(added.body));
  assert.equal(added.body.lapNumber, 2);
  assert.deepEqual(laps(1), [[1, 60_000], [2, 60_000], [3, 60_000]]);
  assert.equal((await call("POST", `/motos/1/refused-reads/${reads[0].id}/add`)).status, 409);
  assert.equal(laps(1).length, 3);

  assert.equal((await call("POST", `/motos/1/refused-reads/${reads[1].id}/dismiss`)).status, 200);
  assert.deepEqual(await list(), { missed: 0, reads: [] });
});

test("a read that matches a lap already there isn't added twice", async () => {
  await read(1, 182);
  const { missed, reads } = await list();
  assert.equal(missed, 0);
  assert.equal((await call("POST", `/motos/1/refused-reads/${reads[0].id}/add`)).status, 409);
  assert.equal(laps(1).length, 3);
});

test("needs a signed-in organizer", async () => {
  signedIn = false;
  assert.equal((await call("GET", "/motos/1/refused-reads")).status, 401);
  assert.equal((await call("POST", "/motos/1/refused-reads/1/add")).status, 401);
  signedIn = true;
});
