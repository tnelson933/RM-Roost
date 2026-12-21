/**
 * A super admin has no club, so the desktop syncs nothing for them. After
 * rmroost.com accepts their sign-in, the desktop asks this server to keep a
 * local sign-in for the admin tools (owner, 2026-12-21).
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import express from "express";
import session from "express-session";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rm-admin-account-"));
process.env.SQLITE_FILE = path.join(dir, "test.db");
process.env.DESKTOP_CONTROL_TOKEN = "control-token-for-tests";
// Nothing answers here, so these sign-ins are offline ones.
process.env.CLOUD_URL = "http://127.0.0.1:9";

const { getDb } = await import("../db");
const { initDb } = await import("../db-init");
initDb();
const db = getDb();
const { default: desktopRouter } = await import("./desktop");
const { default: authRouter } = await import("./auth");

const app = express();
app.use(express.json());
app.use(session({ secret: "test", resave: false, saveUninitialized: false }));
app.use(desktopRouter);
app.use(authRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

after(() => {
  server.close();
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

db.prepare("INSERT INTO clubs (id, name) VALUES (5, 'Club')").run();
db.prepare("INSERT INTO users (id, club_id, email, role) VALUES (7, 5, 'organizer@local.test', 'club_organizer')").run();

const post = async (p: string, body: unknown, headers: Record<string, string> = {}) => {
  const res = await fetch(base + p, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => null) as any };
};
const control = { "x-rm-desktop-control": "control-token-for-tests" };

test("needs the desktop's control token", async () => {
  const res = await post("/desktop/admin-account", { id: 40, email: "admin@local.test", password: "pw-one" });
  assert.equal(res.status, 403);
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM users WHERE id = 40").get() as { n: number }).n, 0);
});

test("a super admin can then sign in here, with no club", async () => {
  assert.equal((await post("/desktop/admin-account", { id: 40, email: "Admin@Local.test", name: "Admin", password: "pw-one" }, control)).status, 200);
  const login = await post("/auth/login", { email: "admin@local.test", password: "pw-one" });
  assert.equal(login.status, 200);
  assert.equal(login.body.user.role, "super_admin");
  assert.equal(login.body.user.clubId, null);
  assert.equal((await post("/auth/login", { email: "admin@local.test", password: "wrong" })).status, 401);

  // A new password on rmroost.com replaces the local one on the next sign-in.
  assert.equal((await post("/desktop/admin-account", { id: 40, email: "admin@local.test", name: "Admin", password: "pw-two" }, control)).status, 200);
  assert.equal((await post("/auth/login", { email: "admin@local.test", password: "pw-two" })).status, 200);
  assert.equal((await post("/auth/login", { email: "admin@local.test", password: "pw-one" })).status, 401);
});

test("never turns a club account into an admin", async () => {
  const res = await post("/desktop/admin-account", { id: 41, email: "organizer@local.test", password: "pw" }, control);
  assert.equal(res.status, 409);
  const row = db.prepare("SELECT role, club_id FROM users WHERE id = 7").get() as { role: string; club_id: number };
  assert.deepEqual({ ...row }, { role: "club_organizer", club_id: 5 });
  // Nor reuses a club account's id.
  assert.equal((await post("/desktop/admin-account", { id: 7, email: "other-admin@local.test", password: "pw" }, control)).status, 409);
});
