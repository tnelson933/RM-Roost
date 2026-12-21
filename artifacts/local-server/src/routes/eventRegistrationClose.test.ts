/**
 * Closing and opening registration by hand on the desktop: the same rule as the
 * website (api-server/src/lib/eventStatusSave.test.ts). The edit form always
 * sends Closes back, cut to the minute.
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import express from "express";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rm-registration-close-"));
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

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
const asForm = (iso: string) => `${iso.slice(0, 16)}:00.000Z`;
const raceDate = inDays(14).slice(0, 10);

db.prepare("INSERT INTO clubs (id, name) VALUES (1, 'Club')").run();
const add = (id: number, status: string, closes: string) =>
  db.prepare("INSERT INTO events (id, club_id, name, date, state, status, registration_open, registration_close) VALUES (?, 1, 'Close test', ?, 'UT', ?, ?, ?)")
    .run(id, raceDate, status, inDays(-30), closes);
const closeOf = (id: number) => (db.prepare("SELECT registration_close AS c FROM events WHERE id = ?").get(id) as { c: string | null }).c;
const patch = async (id: number, body: unknown) => {
  const res = await fetch(`${base}/events/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  assert.equal(res.status, 200, await res.clone().text());
  return (await res.json() as any).status as string;
};
const reload = async (id: number) => (await (await fetch(`${base}/events/${id}`)).json() as any).status as string;

test("offline: Registration Closed picked in the form records the close and stays closed", async () => {
  const closes = inDays(10);
  add(1, "registration_open", closes);
  assert.equal(await patch(1, { status: "registration_closed", registrationClose: asForm(closes) }), "registration_closed");
  assert.ok(new Date(closeOf(1)!) <= new Date());
  assert.equal(await reload(1), "registration_closed");
});

test("offline: Registration Open picked in the form reopens it through the event's last day", async () => {
  const closes = inDays(-1);
  add(2, "registration_closed", closes);
  assert.equal(await patch(2, { status: "registration_open", registrationClose: asForm(closes) }), "registration_open");
  // Not blank: the website ignores a blank close time in a sync.
  assert.equal(closeOf(2), new Date(`${raceDate}T23:59:00`).toISOString());
  assert.equal(await reload(2), "registration_open");
});

test("offline: a changed Closes is honored, and other edits leave Closes alone", async () => {
  add(3, "registration_open", inDays(10));
  const sooner = asForm(inDays(5));
  await patch(3, { status: "registration_closed", registrationClose: sooner });
  assert.equal(closeOf(3), sooner);

  const closes = inDays(10);
  add(4, "registration_open", closes);
  assert.equal(await patch(4, { name: "Typo fixed", status: "registration_open", registrationClose: asForm(closes) }), "registration_open");
  assert.equal(closeOf(4), closes);
});
