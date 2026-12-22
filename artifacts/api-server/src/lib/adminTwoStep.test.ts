/**
 * Two-step sign-in for super admins: an emailed code after the password, computers
 * trusted for 30 days, and nothing at all for clubs or while it's switched off.
 * Needs DATABASE_URL (local or CI database). Rows use ids 997200-997299. Outgoing
 * email is captured in memory; nothing leaves the machine.
 */
import test, { after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import type { AddressInfo } from "node:net";
import express from "express";
import session from "express-session";
import bcrypt from "bcryptjs";
import { pool } from "@workspace/db";

let mail: { to: string; html: string }[] = [];
let mailWorks = true;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: any, init?: any) => {
  if (String(url).startsWith("https://api.resend.com/")) {
    if (!mailWorks) return new Response("down", { status: 500 });
    mail.push(JSON.parse(String(init?.body ?? "{}")));
    return new Response("{}", { status: 200 });
  }
  return realFetch(url, init);
}) as typeof fetch;
process.env.RESEND_API_KEY = "test-capture";

const { storedSecret } = await import("./accountSecurity");
const { adminCodeSends, DEVICE_COOKIE } = await import("./adminTwoStep");
const { SendLimiter } = await import("./emailVerification");
const { resetLoginThrottleForTests } = await import("./loginThrottle");
const { default: authRouter } = await import("../routes/auth");

const [ADMIN, OTHER_ADMIN, ORGANIZER] = [997200, 997201, 997202];
const PASSWORD = "Two-step-password";
const emailOf = (id: number) => `u${id}@two-step.test`;

const migration = await import("node:fs").then((fs) => fs.readFileSync(new URL("../../../../deploy/migrations/0066-admin-two-step.sql", import.meta.url), "utf8"));
await pool.query(migration);
await pool.query(migration); // re-runnable
await pool.query(`CREATE TABLE IF NOT EXISTS "session" ("sid" varchar NOT NULL COLLATE "default" PRIMARY KEY, "sess" json NOT NULL, "expire" timestamp(6) NOT NULL)`);
async function cleanup() {
  await pool.query("DELETE FROM users WHERE id BETWEEN 997200 AND 997299");
  await pool.query("DELETE FROM clubs WHERE id BETWEEN 997200 AND 997299");
}

const app = express();
app.use(express.json());
app.use(session({ secret: crypto.randomBytes(16).toString("hex"), resave: false, saveUninitialized: false }));
app.use(authRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
after(async () => { server.close(); await cleanup(); await pool.end(); globalThis.fetch = realFetch; });

beforeEach(async () => {
  await cleanup();
  const hash = await bcrypt.hash(PASSWORD, 4);
  await pool.query("INSERT INTO clubs (id, name, state) VALUES ($1, 'Two step', 'UT')", [ORGANIZER]);
  await pool.query("INSERT INTO users (id, email, name, role, password_hash) VALUES ($1,$2,'A','super_admin',$5), ($3,$4,'B','super_admin',$5)", [ADMIN, emailOf(ADMIN), OTHER_ADMIN, emailOf(OTHER_ADMIN), hash]);
  await pool.query("INSERT INTO users (id, email, name, role, club_id, password_hash) VALUES ($1,$2,'O','club_organizer',$1,$3)", [ORGANIZER, emailOf(ORGANIZER), hash]);
  Object.assign(adminCodeSends, new SendLimiter([{ max: 1, windowMs: 60_000 }, { max: 5, windowMs: 3_600_000 }]));
  resetLoginThrottleForTests();
  mail = []; mailWorks = true;
  process.env.ADMIN_TWO_STEP = "1";
});

async function login(id: number, extra: Record<string, unknown> = {}, cookie?: string) {
  const res = await realFetch(`${base}/auth/login`, {
    method: "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify({ email: emailOf(id), password: PASSWORD, ...extra }),
  });
  const cookies = res.headers.getSetCookie();
  return { status: res.status, body: await res.json() as any, cookies, session: cookies.some((c) => c.startsWith("connect.sid=")), device: cookies.find((c) => c.startsWith(`${DEVICE_COOKIE}=`)) };
}
const lastCode = () => mail.at(-1)!.html.match(/>(\d{6})</)![1];
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");
const waitOver = () => Object.assign(adminCodeSends, new SendLimiter([]));

test("switched off, a super admin signs in with the password alone", async () => {
  delete process.env.ADMIN_TWO_STEP;
  assert.equal((await login(ADMIN)).status, 200);
  assert.equal(mail.length, 0);
});

test("organizers are never asked", async () => {
  assert.equal((await login(ORGANIZER)).status, 200);
  assert.equal(mail.length, 0);
});

test("a wrong password sends no code and doesn't mention one", async () => {
  const r = await login(ADMIN, { password: "nope" });
  assert.equal(r.status, 401);
  assert.equal(r.body.code, undefined);
  assert.equal(mail.length, 0);
});

test("the password alone gives no session; the emailed code finishes it, once", async () => {
  const first = await login(ADMIN);
  assert.equal(first.status, 401);
  assert.equal(first.body.code, "SIGN_IN_CODE_REQUIRED");
  assert.equal(first.session, false);
  assert.equal(mail.at(-1)!.to, emailOf(ADMIN));
  const code = lastCode();
  assert.ok(!JSON.stringify(first.body).includes(code));

  const results = await Promise.all(Array.from({ length: 4 }, () => login(ADMIN, { signInCode: code })));
  assert.equal(results.filter((r) => r.status === 200).length, 1);
  assert.equal((await login(ADMIN, { signInCode: code })).status, 401);
});

test("five wrong codes spend it, even sent together; the right one no longer works", async () => {
  await login(ADMIN);
  const code = lastCode();
  const tries = await Promise.all(Array.from({ length: 8 }, () => login(ADMIN, { signInCode: wrong(code) })));
  assert.ok(tries.every((r) => r.status === 401 && !r.session));
  const late = await login(ADMIN, { signInCode: code });
  assert.equal(late.status, 401);
  assert.match(late.body.error, /Too many wrong codes/);
});

test("an expired code, another admin's code and nonsense are refused", async () => {
  await login(ADMIN);
  const code = lastCode();
  await login(OTHER_ADMIN);
  if (lastCode() !== code) assert.equal((await login(OTHER_ADMIN, { signInCode: code })).status, 401);
  for (const signInCode of ["", null, 0, {}, ["1"], "12345", "abcdef", true]) assert.equal((await login(ADMIN, { signInCode })).status, 401, JSON.stringify(signInCode));
  await pool.query("UPDATE admin_sign_in_codes SET expires_at = now() - interval '1 second' WHERE user_id = $1", [ADMIN]);
  assert.match((await login(ADMIN, { signInCode: code })).body.error, /expired/);
});

test("signing in again right away doesn't send a second email", async () => {
  await login(ADMIN);
  await login(ADMIN);
  assert.match((await login(ADMIN, { resendCode: true })).body.error, /Wait 1 minute/);
  assert.equal(mail.length, 1);
  const old = lastCode();
  waitOver();
  await login(ADMIN, { resendCode: true });
  assert.equal(mail.length, 2);
  if (lastCode() !== old) assert.equal((await login(ADMIN, { signInCode: old })).status, 401);
  assert.equal((await login(ADMIN, { signInCode: lastCode() })).status, 200);
});

test("a trusted browser skips the code, for that admin only, until the password changes", async () => {
  await login(ADMIN);
  const r = await login(ADMIN, { signInCode: lastCode(), trustDevice: true });
  assert.equal(r.status, 200);
  assert.match(r.device!, /HttpOnly/i);
  assert.equal(r.body.deviceToken, undefined);
  const cookie = r.device!.split(";")[0];
  assert.equal((await login(ADMIN, {}, cookie)).status, 200);
  assert.equal((await login(OTHER_ADMIN, {}, cookie)).status, 401);
  assert.equal((await login(ADMIN, { password: "nope" }, cookie)).status, 401);

  const token = crypto.randomBytes(32).toString("hex");
  await pool.query("INSERT INTO password_setup_tokens (user_id, token, expires_at) VALUES ($1,$2, now() + interval '1 hour')", [ADMIN, storedSecret(token)]);
  assert.equal((await realFetch(`${base}/auth/complete-setup`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, password: PASSWORD }) })).status, 200);
  assert.equal((await login(ADMIN, {}, cookie)).status, 401);
});

test("not ticking Trust leaves no cookie; trust ends after 30 days", async () => {
  await login(ADMIN);
  assert.equal((await login(ADMIN, { signInCode: lastCode() })).device, undefined);
  waitOver();
  await login(ADMIN);
  const cookie = (await login(ADMIN, { signInCode: lastCode(), trustDevice: true })).device!.split(";")[0];
  await pool.query("UPDATE admin_trusted_devices SET expires_at = now() - interval '1 second' WHERE user_id = $1", [ADMIN]);
  assert.equal((await login(ADMIN, {}, cookie)).status, 401);
});

test("the desktop app gets its token in the reply and signs in with it", async () => {
  await login(ADMIN, { desktop: true });
  const r = await login(ADMIN, { desktop: true, signInCode: lastCode() });
  assert.equal(r.status, 200);
  assert.match(r.body.deviceToken, /^[0-9a-f]{64}$/);
  assert.equal((await login(ADMIN, { desktop: true, deviceToken: r.body.deviceToken })).status, 200);
  assert.equal((await login(OTHER_ADMIN, { desktop: true, deviceToken: r.body.deviceToken })).status, 401);
  // What the database holds can't be used as a token.
  const { rows } = await pool.query("SELECT token_hash FROM admin_trusted_devices WHERE user_id = $1", [ADMIN]);
  assert.equal((await login(ADMIN, { desktop: true, deviceToken: rows[0].token_hash })).status, 401);
});

test("if the email can't be sent it says so and nobody gets in", async () => {
  mailWorks = false;
  const r = await login(ADMIN);
  assert.equal(r.status, 401);
  assert.match(r.body.error, /couldn't send/);
});
