/**
 * One thing reads at a time on the desktop, as on the website
 * (api-server/src/lib/timingConflicts.ts): a race can't start while a practice
 * session runs, and a practice can't start while a race runs. The page reads the
 * 409's code and asks to end the other one first.
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import express from "express";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rm-race-or-practice-"));
process.env.SQLITE_FILE = path.join(dir, "test.db");

const { getDb } = await import("../db");
const { initDb } = await import("../db-init");
initDb();
const db = getDb();
const { default: motosRouter } = await import("./motos");
const { default: practiceRouter } = await import("./practice");

const app = express();
app.use(express.json());
app.use((req, _res, next) => { (req as any).session = { userId: 1 }; next(); });
app.use(motosRouter);
app.use(practiceRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

after(() => {
  server.close();
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

db.prepare("INSERT INTO clubs (id, name) VALUES (1, 'Club')").run();
db.prepare("INSERT INTO users (id, club_id, email) VALUES (1, 1, 'organizer@local.test')").run();
db.prepare("INSERT INTO events (id, club_id, name, date, state, status) VALUES (1, 1, 'Race day', '2026-12-18', 'UT', 'race_day')").run();
db.prepare("INSERT INTO motos (id, event_id, name, type, race_class, moto_number, status) VALUES (1, 1, 'Open Moto 1', 'moto', 'Open', 1, 'scheduled')").run();
db.prepare("INSERT INTO motos (id, event_id, name, type, race_class, moto_number, status) VALUES (2, 1, 'Open Moto 2', 'moto', 'Open', 2, 'scheduled')").run();

const call = async (method: string, p: string, body?: unknown) => {
  const res = await fetch(base + p, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => null) as any };
};
const motoStatus = (id: number) => (db.prepare("SELECT status FROM motos WHERE id = ?").get(id) as { status: string }).status;

test("a practice can't start while a race runs, and says which race", async () => {
  assert.equal((await call("PATCH", "/motos/1", { status: "in_progress" })).status, 200);
  const started = await call("POST", "/practice", { name: "Open practice", venueName: "Track" });
  assert.equal(started.status, 409);
  assert.equal(started.body.code, "race_active");
  assert.deepEqual(started.body.races.map((r: any) => r.name), ["Open Moto 1"]);
  // Re-sending in_progress to the running race (enduro tests do) is still fine.
  assert.equal((await call("PATCH", "/motos/1", { status: "in_progress" })).status, 200);
  // Finished: the practice starts.
  assert.equal((await call("PATCH", "/motos/1", { status: "completed" })).status, 200);
  assert.equal((await call("POST", "/practice", { name: "Open practice", venueName: "Track" })).status, 201);
});

test("a race can't start or reopen while a practice runs, and says which practice", async () => {
  const practice = db.prepare("SELECT id FROM practice_sessions WHERE status = 'active'").get() as { id: number };
  const start = await call("PATCH", "/motos/2", { status: "in_progress" });
  assert.equal(start.status, 409);
  assert.equal(start.body.code, "practice_active");
  assert.equal(start.body.practice.id, practice.id);
  assert.equal(motoStatus(2), "scheduled");
  const reopen = await call("POST", "/motos/1/reopen");
  assert.equal(reopen.status, 409);
  assert.equal(reopen.body.code, "practice_active");
  assert.equal(motoStatus(1), "completed");
  // Ended: the race starts, and resuming the practice is refused in turn.
  assert.equal((await call("PATCH", `/practice/${practice.id}`, { status: "ended" })).status, 200);
  assert.equal((await call("PATCH", "/motos/2", { status: "in_progress" })).status, 200);
  const resume = await call("PATCH", `/practice/${practice.id}`, { status: "active" });
  assert.equal(resume.status, 409);
  assert.equal(resume.body.code, "race_active");
});
