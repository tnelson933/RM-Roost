/**
 * Store credits against a real Postgres: nothing leaves without the rider's OK
 * (a parent's for under-18s), and no credit goes out twice. Needs DATABASE_URL
 * (local or CI; only ids 985000-985999 are used and cleaned up).
 */
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { db, pool, ridersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { gatherRaceGasCredits, markAlreadyCredited, resolveRaceGasFile, sendRaceGasCredits, takeRaceGasFile } from "./raceGasCredits";
import { consentProblem, recordConsent, storeCreditsFor } from "./storeCredit";
import { creditNoteHtml } from "./raceDayStats";
import { storeDestination, visitSource } from "./storeVisits";
import storeCreditRouter from "../routes/store-credit";

const CLUB = 985000, EVENT = 985000, ADULT = 985001, KID = 985002, OTHER = 985003;
const range = [985000, 985999];
const q = (sql: string, args: unknown[] = []) => pool.query(sql, args);
let saved: Record<string, unknown> | undefined;
const received: any[] = [];
let signedInAs: number | undefined;
let crm: http.Server, api: http.Server, base = "";

async function cleanup() {
  for (const t of ["race_gas_credits", "race_results", "motos"]) await q(`DELETE FROM ${t} WHERE event_id BETWEEN $1 AND $2`, range);
  await q("DELETE FROM events WHERE id BETWEEN $1 AND $2", range);
  await q("DELETE FROM riders WHERE id BETWEEN $1 AND $2", range);
  await q("DELETE FROM rider_accounts WHERE id BETWEEN $1 AND $2", range);
  await q("DELETE FROM clubs WHERE id BETWEEN $1 AND $2", range);
}
const rider = async (id: number) => (await db.select().from(ridersTable).where(eq(ridersTable.id, id)))[0];
const credit = async (id: number) => (await q("SELECT status, email, street_address FROM race_gas_credits WHERE event_id = $1 AND rider_id = $2", [EVENT, id])).rows[0];
const settle = async (settings: string) => q(`UPDATE race_gas_settings SET ${settings} WHERE id = 1`);

before(async () => {
  await cleanup();
  await q("INSERT INTO race_gas_settings (id) VALUES (1) ON CONFLICT DO NOTHING");
  saved = (await q("SELECT enabled, show_to_riders, endpoint_url, amount FROM race_gas_settings WHERE id = 1")).rows[0];
  crm = http.createServer((req, res) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => { received.push(...JSON.parse(b).credits); res.end("{}"); }); }).listen(0);
  const app = express();
  app.use(express.json(), (req, _res, next) => { (req as any).session = { riderAccountId: signedInAs }; next(); }, storeCreditRouter);
  api = app.listen(0);
  base = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
  await q("INSERT INTO clubs (id, name, state) VALUES ($1, 'Credit Club', 'UT')", [CLUB]);
  await q("INSERT INTO events (id, club_id, name, date, state, status) VALUES ($1, $2, 'Credit Race', '2026-12-01', 'UT', 'completed')", [EVENT, CLUB]);
  await q("INSERT INTO motos (id, event_id, name, type, race_class, moto_number, status) VALUES ($1, $1, 'Moto 1', 'moto', 'Open', 1, 'completed')", [EVENT]);
  for (const [id, dob] of [[ADULT, "1990-05-05"], [KID, "2016-05-05"], [OTHER, "1985-05-05"]] as const) {
    await q("INSERT INTO riders (id, first_name, last_name, email, date_of_birth, street_address, city, home_state, zip) VALUES ($1, 'R', 'T', $2, $3, '1 Main', 'Payson', 'UT', '84651')", [id, id === OTHER ? "other@example.test" : "family@example.test", dob]);
    await q("INSERT INTO race_results (event_id, moto_id, rider_id, race_class, position) VALUES ($1, $1, $2, 'Open', 1)", [EVENT, id]);
  }
  await q("INSERT INTO rider_accounts (id, email, password_hash, email_verified_at) VALUES ($1, 'family@example.test', 'x', now())", [CLUB]);
  await settle(`enabled = false, show_to_riders = true, amount = 15, endpoint_url = 'http://127.0.0.1:${(crm.address() as AddressInfo).port}'`);
});
after(async () => {
  if (saved) await q("UPDATE race_gas_settings SET enabled = $1, show_to_riders = $2, endpoint_url = $3, amount = $4 WHERE id = 1", [saved.enabled, saved.show_to_riders, saved.endpoint_url, saved.amount]);
  await cleanup();
  crm.close();
  api.close();
  await pool.end();
});

test("without the rider's OK nothing is copied, filed or sent", async () => {
  await gatherRaceGasCredits(EVENT);
  assert.deepEqual(await credit(ADULT), { status: "needs_consent", email: null, street_address: null });
  await settle("enabled = true");
  await sendRaceGasCredits(EVENT);
  await settle("enabled = false");
  assert.deepEqual(await takeRaceGasFile(EVENT, false), []);
  assert.equal(received.length, 0);
});

test("a parent has to agree for an under-18, and an unknown age can't agree", async () => {
  assert.match((await recordConsent(await rider(KID), "yes", { asGuardian: false, source: "profile", riderAccountId: null }))!, /parent or guardian/);
  assert.equal((await rider(KID)).storeCreditConsent, null);
  assert.match(consentProblem({ dateOfBirth: null }, "yes", true, "2026-12-22")!, /date of birth/);
  assert.equal(consentProblem({ dateOfBirth: null }, "no", false, "2026-12-22"), null);
  assert.equal(await recordConsent(await rider(KID), "yes", { asGuardian: true, source: "profile", riderAccountId: CLUB }), null);
  const { rows } = await q("SELECT choice, given_as, rider_account_id FROM store_credit_consents WHERE rider_id = $1", [KID]);
  assert.deepEqual(rows, [{ choice: "yes", given_as: "guardian", rider_account_id: CLUB }]);
  assert.equal((await credit(KID)).status, "ready");
});

test("only the account that manages a rider can answer for them", async () => {
  const put = (id: number, body: unknown) => fetch(`${base}/rider/store-credits/${id}/consent`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  assert.equal((await put(ADULT, { choice: "yes" })).status, 401);
  signedInAs = CLUB;
  assert.equal((await put(OTHER, { choice: "yes" })).status, 403);
  assert.equal((await put(ADULT, { choice: "maybe" })).status, 400);
  const ok = await put(ADULT, { choice: "yes" });
  assert.equal(ok.status, 200);
  const { riders } = (await ok.json()) as any;
  assert.deepEqual(riders.map((r: any) => [r.riderId, r.isMinor, r.consent, r.credits[0].state]), [[ADULT, false, "yes", "on_the_way"], [KID, true, "yes", "on_the_way"]]);
});

test("a downloaded credit is never also sent, and can be put back", async () => {
  const [a, b] = await Promise.all([takeRaceGasFile(EVENT, false), takeRaceGasFile(EVENT, false)]);
  assert.equal(a.length + b.length, 2, "two downloads at once don't share a credit");
  assert.equal((await takeRaceGasFile(EVENT, true)).length, 2);
  await settle("enabled = true");
  await gatherRaceGasCredits(EVENT);
  await sendRaceGasCredits(EVENT);
  assert.equal(received.length, 0);
  assert.equal(await resolveRaceGasFile(EVENT, "back"), 2);
  await sendRaceGasCredits(EVENT);
  await sendRaceGasCredits(EVENT);
  assert.deepEqual(received.map((c) => c.riderId).sort(), [ADULT, KID]);
  assert.deepEqual(await takeRaceGasFile(EVENT, false), []);
});

test("stopping keeps what was sent and holds back what wasn't", async () => {
  await q("UPDATE race_gas_credits SET status = 'ready' WHERE event_id = $1 AND rider_id = $2", [EVENT, KID]);
  await settle("enabled = false");
  await recordConsent(await rider(KID), "no", { asGuardian: false, source: "profile", riderAccountId: CLUB });
  await recordConsent(await rider(ADULT), "no", { asGuardian: false, source: "profile", riderAccountId: CLUB });
  assert.deepEqual(await credit(KID), { status: "needs_consent", email: null, street_address: null });
  assert.equal((await credit(ADULT)).status, "sent");
});

test("riders credited before RM Roost asked aren't credited again", async () => {
  assert.equal(await markAlreadyCredited(EVENT), 2);
  await recordConsent(await rider(KID), "yes", { asGuardian: true, source: "profile", riderAccountId: CLUB });
  assert.equal((await credit(KID)).status, "sent");
});

test("with credits hidden, riders see nothing and can't be signed up", async () => {
  await settle("show_to_riders = false");
  assert.deepEqual(await storeCreditsFor([ADULT]), { enabled: false, amount: 15, riders: [] });
  assert.equal((await fetch(`${base}/rider/store-credits/${ADULT}/consent`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ choice: "yes" }) })).status, 409);
});

test("store links only ever open the store, and are counted by place", async () => {
  const open = (to: unknown) => new URL(storeDestination(to, "maintenance"));
  for (const bad of ["https://evil.example/x", "//evil.example", "javascript:alert(1)", "https://rockymountainatvmc.com.evil.example/", "https://www.youtube.com/@rmatvmc", ["a"], undefined]) {
    assert.equal(open(bad).origin + open(bad).pathname, "https://www.rockymountainatvmc.com/", String(bad));
  }
  const part = open("/search/go?w=oil%20filter");
  assert.equal(part.pathname + "?w=" + part.searchParams.get("w"), "/search/go?w=oil filter");
  assert.equal(part.searchParams.get("utm_source"), "rmroost");
  assert.equal(visitSource("someone@example.test"), "other");
  const visits = async () => Number((await q("SELECT coalesce(sum(visits), 0) AS n FROM store_visits WHERE source = 'maintenance'")).rows[0].n);
  const before = await visits();
  const res = await fetch(`${base}/public/store?from=maintenance&to=https://evil.example`, { redirect: "manual" });
  assert.equal(res.status, 302);
  assert.match(res.headers.get("location")!, /^https:\/\/www\.rockymountainatvmc\.com\//);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(await visits(), before + 1);
});

test("the results email says what's left to do", () => {
  assert.equal(creditNoteHtml(undefined, "https://x"), "");
  assert.match(creditNoteHtml({ amount: "15.00", status: "needs_consent" }, "https://x"), /\$15<\/strong>.*OK to send it/);
  assert.match(creditNoteHtml({ amount: "12.50", status: "sent" }, "https://x"), /\$12\.50<\/strong>.*Visit the store/);
});
