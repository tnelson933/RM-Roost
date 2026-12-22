/** A super admin on the desktop is asked for the emailed code, and then not again (api-server lib/adminTwoStep). */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import express from "express";
import session from "express-session";

// A pretend rmroost.com: wants code 123456 unless it's shown the token it handed out.
const TOKEN = "f".repeat(64);
const asked: any[] = [];
const cloud = express();
cloud.use(express.json());
cloud.post("/api/auth/login", (req, res) => {
  asked.push(req.body);
  if (req.body.deviceToken !== TOKEN && req.body.signInCode !== "123456") {
    return res.status(401).json({ code: "SIGN_IN_CODE_REQUIRED", error: "We emailed you a 6-digit code." });
  }
  res.setHeader("set-cookie", "connect.sid=cloud; Path=/");
  return res.json({ user: { id: 40 }, token: "session", ...(req.body.signInCode ? { deviceToken: TOKEN } : {}) });
});
const cloudServer = cloud.listen(0);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rm-admin-code-"));
process.env.SQLITE_FILE = path.join(dir, "test.db");
process.env.DESKTOP_CONTROL_TOKEN = "control-token-for-tests";
process.env.CLOUD_URL = `http://127.0.0.1:${(cloudServer.address() as AddressInfo).port}`;

const { getDb } = await import("../db");
const { initDb } = await import("../db-init");
initDb();
const { default: desktopRouter } = await import("./desktop");
const { default: authRouter } = await import("./auth");

const app = express();
app.use(express.json());
app.use(session({ secret: "test", resave: false, saveUninitialized: false }));
app.use(desktopRouter);
app.use(authRouter);
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
after(() => { server.close(); cloudServer.close(); getDb().close(); fs.rmSync(dir, { recursive: true, force: true }); });

const post = async (p: string, body: unknown, headers: Record<string, string> = {}) => {
  const res = await fetch(base + p, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  return { status: res.status, cookie: res.headers.get("set-cookie"), body: await res.json().catch(() => null) as any };
};
const account = (extra = {}) => post("/desktop/admin-account", { id: 40, email: "admin@local.test", password: "pw", ...extra }, { "x-rm-desktop-control": "control-token-for-tests" });
const login = (extra = {}) => post("/auth/login", { email: "admin@local.test", password: "pw", ...extra });

test("asks for the code, takes it, then remembers this computer", async () => {
  assert.equal((await account()).status, 200);
  const first = await login();
  assert.equal(first.status, 401);
  assert.equal(first.body.code, "SIGN_IN_CODE_REQUIRED");
  assert.equal(first.body.error, "We emailed you a 6-digit code.");
  assert.equal(first.cookie, null);

  assert.equal((await login({ signInCode: "999999" })).status, 401);
  assert.equal((await login({ resendCode: true })).status, 401);
  assert.equal(asked.at(-1).resendCode, true);
  const done = await login({ signInCode: "123456" });
  assert.equal(done.status, 200);
  assert.equal(done.body.deviceToken, undefined);

  assert.equal((await login()).status, 200);
  assert.equal(asked.at(-1).deviceToken, TOKEN);
});

test("a first sign-in on a new computer passes its token along, so one code is enough", async () => {
  getDb().prepare("DELETE FROM desktop_admin_devices").run();
  assert.equal((await account({ deviceToken: TOKEN })).status, 200);
  assert.equal((await login()).status, 200);
  // A wrong password here never reaches the website, so it sends no code.
  const before = asked.length;
  assert.equal((await login({ password: "wrong" })).status, 401);
  assert.equal(asked.length, before);
});
