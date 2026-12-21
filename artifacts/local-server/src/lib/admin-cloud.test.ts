/**
 * A super admin on the desktop works on rmroost.com live, under their own
 * sign-in (owner, 2026-12-21). The club account that syncs on the same computer
 * must never be used for them, nor its local data shown to them.
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import type { AddressInfo } from "node:net";
import bcrypt from "bcryptjs";

// A stand-in rmroost.com that records who each request came from.
const seen: Array<{ method: string; url: string; cookie: string; body: string }> = [];
let adminPassword = "admin-pw";
let mirroring = false;
let cloudDown = false;
const cloud = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    if (cloudDown) { req.socket.destroy(); return; }
    const cookie = String(req.headers.cookie ?? "");
    seen.push({ method: req.method!, url: req.url!, cookie, body });
    const json = (status: number, data: unknown, headers: Record<string, string> = {}) => {
      res.writeHead(status, { "content-type": "application/json", ...headers });
      res.end(JSON.stringify(data));
    };
    if (req.url === "/api/auth/login") {
      const { email, password } = JSON.parse(body);
      if (email === "admin@local.test" && password === adminPassword) return json(200, {}, { "set-cookie": "connect.sid=admin-cloud; Path=/; HttpOnly" });
      if (email === "club@local.test") return json(200, {}, { "set-cookie": "connect.sid=club-cloud; Path=/; HttpOnly" });
      return json(401, { error: "no" });
    }
    if (cookie !== "connect.sid=admin-cloud") return json(cookie ? 200 : 401, { as: cookie });
    if (req.url === "/api/auth/me") {
      return json(200, mirroring
        ? { id: 9, role: "club_organizer", clubId: 77, mirror: { adminId: 40 } }
        : { id: 40, role: "super_admin", clubId: null, mirror: null });
    }
    if (req.url === "/api/admin/mirror") { mirroring = true; return json(200, { ok: true }); }
    return json(200, { cloud: req.url });
  });
});
await new Promise<void>((r) => cloud.listen(0, "127.0.0.1", () => r()));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rm-admin-cloud-"));
process.env.SQLITE_FILE = path.join(dir, "test.db");
process.env.CLOUD_URL = `http://127.0.0.1:${(cloud.address() as AddressInfo).port}`;

const { default: app } = await import("../app");
const { getDb } = await import("../db");
const { setRuntimeCloudCredentials } = await import("./cloud-session");
const db = getDb();
const server = app.listen(0, "127.0.0.1");
await new Promise<void>((r) => server.once("listening", () => r()));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

after(() => {
  server.close();
  server.closeAllConnections();
  cloud.close();
  cloud.closeAllConnections();
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

db.prepare("INSERT INTO clubs (id, name) VALUES (5, 'Local club')").run();
const hash = (pw: string) => bcrypt.hashSync(pw, 4);
db.prepare("INSERT INTO users (id, club_id, email, role, password_hash) VALUES (7, 5, 'club@local.test', 'club_organizer', ?)").run(hash("club-pw"));
db.prepare("INSERT INTO users (id, club_id, email, role, password_hash) VALUES (40, 0, 'admin@local.test', 'super_admin', ?)").run(hash("admin-pw"));
db.prepare("INSERT INTO events (id, club_id, name, date, state, status) VALUES (1, 5, 'Local event', '2026-12-22', 'UT', 'race_day')").run();
// The club account that syncs on this computer.
setRuntimeCloudCredentials({ email: "club@local.test", password: "club-pw", cloudUrl: process.env.CLOUD_URL });

const call = async (method: string, p: string, cookie = "", body?: unknown) => {
  const res = await fetch(base + p, {
    method,
    headers: { ...(cookie ? { cookie } : {}), ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, setCookie: res.headers.getSetCookie(), body: (await res.json().catch(() => null)) as any };
};
const signIn = async (email: string, password: string, cookie = "") => {
  const res = await call("POST", "/auth/login", cookie, { email, password });
  return { ...res, cookie: res.setCookie.map((c) => c.split(";")[0]).join("; ") };
};
const last = () => seen[seen.length - 1];

test("a super admin's pages come from the cloud as that admin, even ones the desktop has offline", async () => {
  const admin = await signIn("admin@local.test", "admin-pw");
  assert.equal(admin.status, 200);
  assert.doesNotMatch(admin.cookie, /admin-cloud/);

  const me = await call("GET", "/auth/me", admin.cookie);
  assert.equal(me.body.role, "super_admin");
  assert.equal(me.body.liveCloud, true);

  for (const p of ["/admin/platform-stats?from=2026-01-01", "/events", "/events/1", "/clubs", "/riders", "/admin/users"]) {
    const res = await call("GET", p, admin.cookie);
    assert.deepEqual(res.body, { cloud: `/api${p}` });
    assert.equal(res.setCookie.length, 0);
    assert.equal(last().cookie, "connect.sid=admin-cloud");
  }
  // Writes too: the local copy isn't touched.
  await call("PATCH", "/events/1", admin.cookie, { name: "Changed" });
  assert.equal(last().method, "PATCH");
  assert.deepEqual(JSON.parse(last().body), { name: "Changed" });
  assert.equal((db.prepare("SELECT name FROM events WHERE id = 1").get() as { name: string }).name, "Local event");
});

test("mirroring shows the organizer's account, and a dropped connection doesn't change whose it is", async () => {
  const admin = await signIn("admin@local.test", "admin-pw");
  assert.equal((await call("POST", "/admin/mirror", admin.cookie, { email: "someone@local.test" })).status, 200);
  assert.equal((await call("GET", "/auth/me", admin.cookie)).body.clubId, 77);
  cloudDown = true;
  const me = await call("GET", "/auth/me", admin.cookie);
  assert.equal(me.status, 200);
  assert.equal(me.body.clubId, 77);
  assert.equal((await call("GET", "/events", admin.cookie)).status, 503);
  cloudDown = false;
  mirroring = false;
});

test("the club's own sign-in still uses this computer's data and the club's cloud account", async () => {
  const admin = await signIn("admin@local.test", "admin-pw");
  // Same window: the admin signs out by signing in as the club.
  const club = await signIn("club@local.test", "club-pw", admin.cookie);
  assert.equal(club.status, 200);
  const me = await call("GET", "/auth/me", club.cookie);
  assert.equal(me.body.clubId, 5);
  assert.equal(me.body.liveCloud, undefined);
  assert.equal((await call("GET", "/events/1", club.cookie)).body.name, "Local event");
  await call("GET", "/something-cloud-only", club.cookie);
  assert.equal(last().cookie, "connect.sid=club-cloud");
  // The admin's old session is finished.
  assert.equal((await call("GET", "/auth/me", admin.cookie)).status, 401);
});

test("signed in offline: the sign-in works, and other pages never fall back to the club's account or data", async () => {
  cloudDown = true;
  const admin = await signIn("admin@local.test", "admin-pw");
  assert.equal(admin.status, 200);
  cloudDown = false;
  const me = await call("GET", "/auth/me", admin.cookie);
  assert.equal(me.body.role, "super_admin");
  assert.equal(me.body.clubId, null);
  const before = seen.length;
  for (const p of ["/events", "/events/1", "/admin/users", "/something-cloud-only"]) {
    const res = await call("GET", p, admin.cookie);
    assert.equal(res.status, 503);
    assert.match(res.body.error, /signed in without internet/);
  }
  assert.equal(seen.length, before);
});

test("a password changed on rmroost.com stops working here", async () => {
  adminPassword = "new-pw";
  assert.equal((await signIn("admin@local.test", "admin-pw")).status, 401);
  adminPassword = "admin-pw";
});

test("signing out ends the cloud session too", async () => {
  const admin = await signIn("admin@local.test", "admin-pw");
  await call("POST", "/auth/logout", admin.cookie);
  await new Promise((r) => setTimeout(r, 200));
  assert.ok(seen.some((s) => s.url === "/api/auth/logout" && s.cookie === "connect.sid=admin-cloud"));
  assert.equal((await call("GET", "/auth/me", admin.cookie)).status, 401);
});
