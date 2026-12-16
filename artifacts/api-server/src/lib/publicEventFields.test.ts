/**
 * What the rider app's Near Me list and event page get from the public event
 * endpoints: race style, club logo, club website and flyer, never the club's
 * contact details, and no draft or test events in the list (needs
 * DATABASE_URL; only ids 997400-997499 are used and cleaned up).
 */
import test, { after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import express from "express";
import { pool } from "@workspace/db";

const BASE = 997400;
const CLUB = BASE + 1;
const BARE_CLUB = BASE + 2;
const MX = BASE + 10;
const ENDURO = BASE + 11;
const XC = BASE + 12;
const DRAFT = BASE + 13;
const TEST_EVENT = BASE + 14;

async function cleanup() {
  await pool.query("DELETE FROM events WHERE id BETWEEN $1 AND $2", [BASE, BASE + 99]);
  await pool.query("DELETE FROM clubs WHERE id BETWEEN $1 AND $2", [BASE, BASE + 99]);
}

const hasDb = !!process.env.DATABASE_URL;
let base = "";
let server: ReturnType<express.Express["listen"]> | null = null;

if (hasDb) {
  await cleanup();
  const { default: events } = await import("../routes/events");
  const { default: dashboard } = await import("../routes/dashboard");
  const app = express();
  app.use(events, dashboard); // signed out: no session, no club
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  await pool.query(
    "INSERT INTO clubs (id, name, state, logo_url, website, contact_email, contact_phone) VALUES ($1, 'Flyer club', 'UT', '/api/storage/uploads/logo.png', 'flyerclub.example', 'private@flyerclub.example', '801-555-0100')",
    [CLUB],
  );
  await pool.query("INSERT INTO clubs (id, name, state) VALUES ($1, 'Bare club', 'UT')", [BARE_CLUB]);
  const day = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
  const event = (id: number, club: number, style: string, status: string, image: string | null, isTest = false) =>
    pool.query(
      "INSERT INTO events (id, club_id, name, date, state, status, race_style, image_url, is_test) VALUES ($1, $2, 'Public fields', $3, 'UT', $4, $5, $6, $7)",
      [id, club, day, status, style, image, isTest],
    );
  await event(MX, CLUB, "motocross", "registration_open", "/api/storage/uploads/flyer.png");
  await event(ENDURO, CLUB, "enduro", "registration_open", null);
  await event(XC, BARE_CLUB, "cross_country", "registration_open", null);
  await event(DRAFT, CLUB, "enduro", "draft", "/api/storage/uploads/draft.png");
  await event(TEST_EVENT, CLUB, "enduro", "registration_open", null, true);
}

after(async () => { if (!hasDb) return; server?.close(); await cleanup(); await pool.end(); });

const get = async (path: string) => {
  const res = await fetch(base + path);
  return { status: res.status, json: await res.json() as any };
};

test("the upcoming list sends each race's style, without drafts or test events", { skip: !hasDb }, async () => {
  const { status, json } = await get("/public/upcoming");
  assert.equal(status, 200);
  const mine = json.filter((e: any) => e.eventId >= BASE && e.eventId <= BASE + 99);
  assert.deepEqual(
    mine.map((e: any) => [e.eventId, e.raceStyle]).sort((a: any, b: any) => a[0] - b[0]),
    [[MX, "motocross"], [ENDURO, "enduro"], [XC, "cross_country"]],
  );
});

test("the event page gets the club's logo and website and the flyer, not its email or phone", { skip: !hasDb }, async () => {
  const { status, json } = await get(`/events/${MX}`);
  assert.equal(status, 200);
  assert.equal(json.clubLogoUrl, "/api/storage/uploads/logo.png");
  assert.equal(json.clubWebsite, "flyerclub.example");
  assert.equal(json.imageUrl, "/api/storage/uploads/flyer.png");
  assert.doesNotMatch(JSON.stringify(json), /private@flyerclub|555-0100/);
});

test("a club and event without them send null", { skip: !hasDb }, async () => {
  const { json } = await get(`/events/${XC}`);
  assert.deepEqual([json.clubLogoUrl, json.clubWebsite, json.imageUrl], [null, null, null]);
});

test("a draft's page stays hidden", { skip: !hasDb }, async () => {
  assert.equal((await get(`/events/${DRAFT}`)).status, 404);
});
