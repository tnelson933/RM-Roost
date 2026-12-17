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

// ── Closing and opening registration by hand from the edit form ─────────────
// The form always sends Closes back, cut to the minute the picker shows.
const { registrationOpenNow } = await import("./eventStatus");
const asForm = (iso: string) => `${new Date(iso).toISOString().slice(0, 16)}:00.000Z`;
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
const windowOf = async (id: number) =>
  (await pool.query("SELECT status, date::text AS date, state, registration_open AS \"registrationOpen\", registration_close AS \"registrationClose\" FROM events WHERE id = $1", [id])).rows[0];
/** Whether riders could enter once the event has moved to Race Day. */
const openOnRaceDay = async (id: number) => registrationOpenNow({ ...(await windowOf(id)), status: "race_day" });
async function eventClosing(id: number, status: string, closes: string | null, opens = openedAt) {
  await openEvent(id);
  await pool.query("UPDATE events SET status = $2, registration_open = $3, registration_close = $4 WHERE id = $1", [id, status, opens, closes]);
}

test("Registration Closed picked in the form stays closed on race day, though Closes was later", { skip: !hasDb }, async () => {
  const id = BASE + 20;
  const closes = inDays(10);
  await eventClosing(id, "registration_open", closes);
  assert.equal(await patch(id, { status: "registration_closed", registrationOpen: asForm(openedAt), registrationClose: asForm(closes) }), "registration_closed");
  assert.ok(new Date((await windowOf(id)).registrationClose) <= new Date(), "the close time is recorded as now");
  assert.equal(await openOnRaceDay(id), false);
  // Later saves send the recorded time back and leave it closed.
  const recorded = (await windowOf(id)).registrationClose;
  assert.equal(await patch(id, { name: "Status test (typo)", status: "registration_closed", registrationClose: asForm(recorded) }), "registration_closed");
  assert.equal(new Date((await windowOf(id)).registrationClose).getTime(), new Date(recorded).getTime());
  assert.equal(await openOnRaceDay(id), false);
});

test("Registration Open picked in the form reopens it, though Closes had passed, through race day", { skip: !hasDb }, async () => {
  const id = BASE + 21;
  // Seconds and all: a close recorded by hand isn't on a whole minute.
  const closes = new Date(Date.now() - 86_400_000).toISOString().slice(0, 17) + "33.123Z";
  await eventClosing(id, "registration_closed", closes);
  assert.equal(await patch(id, { status: "registration_open", registrationOpen: asForm(openedAt), registrationClose: asForm(closes) }), "registration_open");
  assert.equal((await windowOf(id)).registrationClose, null);
  assert.equal(await reload(id), "registration_open");
  assert.equal(await openOnRaceDay(id), true);
});

test("a Closes the organizer changed in the same save is honored", { skip: !hasDb }, async () => {
  const id = BASE + 22;
  await eventClosing(id, "registration_open", inDays(10));
  const sooner = asForm(inDays(5));
  assert.equal(await patch(id, { status: "registration_closed", registrationClose: sooner }), "registration_closed");
  assert.equal(new Date((await windowOf(id)).registrationClose).toISOString(), sooner);

  const other = BASE + 23;
  await eventClosing(other, "registration_closed", inDays(-1));
  assert.equal(await patch(other, { status: "registration_open", registrationClose: sooner }), "registration_open");
  assert.equal(new Date((await windowOf(other)).registrationClose).toISOString(), sooner);
});

test("saving other edits never moves Closes: open through race day stays open, a passed close stays passed", { skip: !hasDb }, async () => {
  const id = BASE + 24;
  const closes = inDays(14);
  await eventClosing(id, "registration_open", closes);
  assert.equal(await patch(id, { name: "Status test (typo)", status: "registration_open", registrationClose: asForm(closes) }), "registration_open");
  assert.equal(new Date((await windowOf(id)).registrationClose).getTime(), new Date(closes).getTime());
  assert.equal(await openOnRaceDay(id), true);

  // The window closed while the form was open: the typo fix doesn't reopen it.
  const late = BASE + 25;
  const passed = inDays(-1);
  await eventClosing(late, "registration_open", passed);
  await patch(late, { name: "Status test (typo)", status: "registration_open", registrationClose: asForm(passed) });
  assert.equal(await openOnRaceDay(late), false);
});

test("closing before registration opens leaves a window the form can save again", { skip: !hasDb }, async () => {
  const id = BASE + 26;
  const opens = inDays(3);
  const closes = inDays(10);
  await eventClosing(id, "draft", closes, opens);
  await pool.query("UPDATE events SET street_address = '1 Test Rd' WHERE id = $1", [id]);
  assert.equal(await patch(id, { status: "registration_closed", registrationOpen: asForm(opens), registrationClose: asForm(closes) }), "registration_closed");
  const w = await windowOf(id);
  assert.equal(await patch(id, { status: "registration_closed", registrationOpen: asForm(w.registrationOpen), registrationClose: asForm(w.registrationClose) }), "registration_closed");
});

// Track location (owner request, 2026-12-17): a street address or the organizer's GPS coordinates.
test("a draft goes out only with a street address or GPS coordinates; race-day status changes never need one", { skip: !hasDb }, async () => {
  const id = BASE + 27;
  await eventClosing(id, "draft", inDays(10), inDays(-1));
  await pool.query("UPDATE events SET street_address = NULL, track_lat = NULL, track_lng = NULL, track_coords_manual = false WHERE id = $1", [id]);
  const send = (body: object) => fetch(`${base}/events/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const refused = await send({ status: "registration_open" });
  assert.equal(refused.status, 400);
  assert.match(((await refused.json()) as any).error, /street address or its GPS coordinates/);
  assert.equal((await send({ status: "registration_open", trackLat: 95, trackLng: -105 })).status, 400);
  const pinned = await send({ status: "registration_open", trackLat: 39.755543, trackLng: -105.2211 });
  assert.equal(pinned.status, 200);
  const row = (await pool.query("SELECT track_lat, track_lng, track_coords_manual FROM events WHERE id = $1", [id])).rows[0];
  assert.deepEqual([row.track_lat, row.track_lng, row.track_coords_manual], [39.755543, -105.2211, true]);
  // Quick Check-In off keeps the organizer's pin.
  assert.equal((await send({ quickCheckinEnabled: false })).status, 200);
  assert.equal((await pool.query("SELECT track_lat FROM events WHERE id = $1", [id])).rows[0].track_lat, 39.755543);
  // An older event with neither still runs race day.
  await pool.query("UPDATE events SET track_lat = NULL, track_lng = NULL, track_coords_manual = false WHERE id = $1", [id]);
  assert.equal((await send({ status: "race_day" })).status, 200);
  assert.equal((await send({ status: "completed" })).status, 200);
});
