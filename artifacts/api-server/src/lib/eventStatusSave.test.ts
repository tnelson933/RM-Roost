/**
 * Saving an event keeps the status the organizer picked (QA report WEB-RD-07:
 * Race Day went back to Registration Open after every save). Runs the real
 * events router against a real Postgres (needs DATABASE_URL; only ids
 * 997000-997099 are used and cleaned up).
 */
import test, { after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import express from "express";
import { pool } from "@workspace/db";

const BASE = 997000;
const TOP = 997099;
const CLUB = BASE + 1;

async function cleanup() {
  await pool.query("DELETE FROM events WHERE club_id BETWEEN $1 AND $2", [BASE, TOP]);
  await pool.query("DELETE FROM clubs WHERE id BETWEEN $1 AND $2", [BASE, TOP]);
}

const hasDb = !!process.env.DATABASE_URL;
let base = "";
let server: ReturnType<express.Express["listen"]> | null = null;

if (hasDb) {
  await cleanup();
  const { default: eventsRouter } = await import("../routes/events");
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    (req as any).session = { userId: 1 };
    res.locals.staffClubId = CLUB;
    res.locals.callerClubId = CLUB;
    next();
  });
  app.use(eventsRouter);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await pool.query("INSERT INTO clubs (id, name, state) VALUES ($1, 'Status club', 'UT')", [CLUB]);
}

after(async () => { if (!hasDb) return; server?.close(); await cleanup(); await pool.end(); });

const patch = async (id: number, body: unknown) => {
  const res = await fetch(`${base}/events/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  assert.equal(res.status, 200, await res.clone().text());
  return (await res.json() as any).status as string;
};
const stored = async (id: number) => (await pool.query("SELECT status FROM events WHERE id = $1", [id])).rows[0].status as string;
const reload = async (id: number) => (await (await fetch(`${base}/events/${id}`)).json() as any).status as string;

// Two weeks out, registration open since last month: the dates say Registration Open.
const future = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
const later = new Date(Date.now() + 21 * 86_400_000).toISOString().slice(0, 10);
const openedAt = new Date(Date.now() - 30 * 86_400_000).toISOString();

async function openEvent(id: number) {
  await pool.query(
    "INSERT INTO events (id, club_id, name, date, state, status, registration_open) VALUES ($1, $2, 'Status test', $3, 'UT', 'registration_open', $4)",
    [id, CLUB, future, openedAt],
  );
}

test("Race Day picked before the event date is kept, on reload and after other edits", { skip: !hasDb }, async () => {
  const id = BASE + 10;
  await openEvent(id);
  assert.equal(await patch(id, { status: "race_day" }), "race_day");
  assert.equal(await stored(id), "race_day");
  assert.equal(await reload(id), "race_day");
  // The edit form sends the current status back with every save.
  assert.equal(await patch(id, { name: "Status test (fixed typo)", status: "race_day" }), "race_day");
  assert.equal(await reload(id), "race_day");
  // And the organizer can take it back off Race Day.
  assert.equal(await patch(id, { status: "registration_open" }), "registration_open");
});

test("a picked status is kept; a new registration window still decides it", { skip: !hasDb }, async () => {
  const id = BASE + 11;
  await openEvent(id);
  assert.equal(await patch(id, { status: "registration_closed" }), "registration_closed");
  assert.equal(await reload(id), "registration_closed");

  // Moving the window (status sent back unchanged) recomputes from the dates.
  const other = BASE + 13;
  await openEvent(other);
  const inAWeek = new Date(Date.now() + 7 * 86_400_000).toISOString();
  assert.equal(await patch(other, { registrationOpen: inAWeek, status: "registration_open" }), "draft");
  assert.equal(await patch(other, { registrationOpen: openedAt, status: "draft" }), "registration_open");
});

test("a completed event moved to a later date reopens", { skip: !hasDb }, async () => {
  const id = BASE + 12;
  await openEvent(id);
  assert.equal(await patch(id, { status: "completed" }), "completed");
  assert.equal(await reload(id), "completed");
  assert.equal(await patch(id, { date: later, status: "completed" }), "registration_open");
});
