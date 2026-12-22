// Integration test (CI): one computer is in charge of each race.
// The real API and two desktops (each its own offline server, database and sync
// engine) work on the same races. Before 2026-12 whoever synced last won: finishing
// a race on the website ended it on the desktop timing it, and two desktops
// overwrote each other's laps.
//
//   DATABASE_URL=postgres://postgres@127.0.0.1:5432/<throwaway> <node 20 or Electron as Node> \
//     --import <tsx loader> scripts/ci/race-in-charge.mts
// API_NODE: the Node that runs the API (default: this one). Refuses non-local databases.
import { spawn, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const need = (pkg: string) => createRequire(path.join(root, pkg, "package.json"));
const { Client } = need("lib/db")("pg");
const Database = need("artifacts/local-server")("better-sqlite3");
const bcrypt = need("artifacts/local-server")("bcryptjs");
const databaseUrl = process.env.DATABASE_URL ?? "";
if (!["localhost", "127.0.0.1"].includes(databaseUrl && new URL(databaseUrl).hostname)) {
  console.error("race-in-charge: DATABASE_URL must be a throwaway local database");
  process.exit(2);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise<number>((resolve) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const { port } = s.address() as { port: number }; s.close(() => resolve(port)); }); });

const CLUB = 983_001, EVENT = 983_100, RIDER = 983_000, range = [983_000, 983_999];
const tag = (n: number) => `e20098300000000000000${String(n).padStart(3, "0")}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rm-in-charge-"));
const pg = new Client({ connectionString: databaseUrl });
await pg.connect();
const children: ChildProcess[] = [], logs: number[] = [], closers: Array<() => void> = [];
const start = (name: string, command: string, args: string[], env: NodeJS.ProcessEnv) => {
  const log = fs.openSync(path.join(dir, `${name}.log`), "w");
  logs.push(log);
  children.push(spawn(command, args, { cwd: dir, env, stdio: ["ignore", log, log] }));
};
const ready = async (name: string, url: string) => {
  const deadline = Date.now() + 60_000;
  while (!(await fetch(`${url}/api/healthz`).then((r) => r.ok, () => false))) {
    if (Date.now() > deadline) throw new Error(`${name} did not start:\n${fs.readFileSync(path.join(dir, `${name}.log`), "utf8").slice(-2500)}`);
    await sleep(200);
  }
};
const cleanup = async () => {
  for (const t of ["race_gas_credits", "lap_crossings", "race_results", "checkins", "motos", "registrations", "rfid_assignments", "event_publication"]) await pg.query(`DELETE FROM ${t} WHERE event_id BETWEEN $1 AND $2`, range);
  await pg.query("DELETE FROM events WHERE id BETWEEN $1 AND $2", range);
  await pg.query("DELETE FROM riders WHERE id BETWEEN $1 AND $2", range);
  for (const t of ["refused_reads", "club_computers", "users"]) await pg.query(`DELETE FROM ${t} WHERE club_id = $1`, [CLUB]);
  await pg.query("DELETE FROM clubs WHERE id = $1", [CLUB]);
};

const password = randomBytes(9).toString("hex");
/** A signed-in client of one server. */
async function client(base: string) {
  const login = await fetch(`${base}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "ci-charge@example.test", password }) });
  assert.equal(login.status, 200, await login.text());
  const cookie = login.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  return async (method: string, p: string, body?: unknown) => {
    const res = await fetch(`${base}/api${p}`, { method, headers: { "content-type": "application/json", cookie, origin: base }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: (await res.json().catch(() => null)) as any };
  };
}

let failed = false;
try {
  await cleanup();
  await pg.query("INSERT INTO clubs (id, name, state) VALUES ($1, 'CI Charge Club', 'UT')", [CLUB]);
  await pg.query("INSERT INTO users (email, name, role, club_id, password_hash) VALUES ('ci-charge@example.test', 'CI', 'club_organizer', $1, $2)", [CLUB, bcrypt.hashSync(password, 4)]);
  await pg.query("INSERT INTO events (id, club_id, name, date, state, status) VALUES ($1, $2, 'Today', $3, 'UT', 'race_day')", [EVENT, CLUB, new Date().toISOString().slice(0, 10)]);
  for (let n = 1; n <= 9; n++) {
    await pg.query("INSERT INTO riders (id, first_name, last_name) VALUES ($1, $2, 'T')", [RIDER + n, `R${n}`]);
    await pg.query("INSERT INTO registrations (event_id, rider_id, race_class, status, payment_status) VALUES ($1, $2, 'Open', 'confirmed', 'paid')", [EVENT, RIDER + n]);
    await pg.query("INSERT INTO rfid_assignments (event_id, rider_id, rfid_number) VALUES ($1, $2, $3)", [EVENT, RIDER + n, tag(n)]);
    await pg.query("INSERT INTO motos (id, event_id, name, type, race_class, moto_number) VALUES ($1, $2, $3, 'moto', 'Open', $4)", [EVENT + n, EVENT, `Moto ${n}`, n]);
  }
  const { ELECTRON_RUN_AS_NODE: _e, ...plainEnv } = process.env;
  const apiPort = await freePort(), site = `http://127.0.0.1:${apiPort}`;
  start("api", process.env.API_NODE ?? process.execPath, [path.join(root, "artifacts/api-server/dist/index.mjs")], { ...plainEnv, PORT: String(apiPort), NODE_ENV: "development", SESSION_SECRET: randomBytes(32).toString("hex") });
  await ready("api", site);
  const { SyncEngine } = await import(pathToFileURL(path.join(root, "artifacts/desktop/src/sync-engine.ts")).href);

  /** One laptop: its own offline server and database, synced only when told to. */
  const desktop = async (name: string) => {
    const file = path.join(dir, `${name}.db`), port = await freePort(), base = `http://127.0.0.1:${port}`;
    start(name, process.execPath, [...process.execArgv, path.join(root, "artifacts/local-server/src/index.ts")], { ...process.env, PORT: String(port), SQLITE_FILE: file, CLOUD_URL: site, CLUB_ID: "", CLOUD_EMAIL: "", CLOUD_PASSWORD: "", SYNC_TOKEN: "" });
    await ready(name, base);
    const engine = new SyncEngine({ dbPath: file, cloudUrl: site, clubId: String(CLUB), email: "ci-charge@example.test", password });
    const db = new Database(file);
    closers.push(() => { engine.destroy?.(); db.close(); });
    const sync = async () => { for (let i = 0; i < 2; i++) { await engine.flush(); assert.equal(engine.getState().status, "idle", engine.getState().lastError ?? ""); } };
    await sync();
    const call = await client(base);
    return {
      sync, call,
      read: (rider: number, at: number) => call("POST", "/timing/active/crossing", { rfidNumber: tag(rider), crossingTime: new Date(at).toISOString() }),
      moto: (n: number) => db.prepare("SELECT * FROM motos WHERE id = ?").get(EVENT + n) as any,
      laps: (n: number) => (db.prepare("SELECT rider_id FROM lap_crossings WHERE moto_id = ? ORDER BY crossing_time").all(EVENT + n) as any[]).map((r) => r.rider_id - RIDER),
      waiting: () => (db.prepare("SELECT COUNT(*) AS n FROM _write_queue WHERE synced_at IS NULL").get() as any).n as number,
    };
  };
  const web = await client(site);
  const a = await desktop("laptop-a"), b = await desktop("laptop-b");
  const cloud = {
    moto: async (n: number) => (await pg.query("SELECT * FROM motos WHERE id = $1", [EVENT + n])).rows[0],
    laps: async (n: number) => (await pg.query("SELECT rider_id FROM lap_crossings WHERE moto_id = $1 ORDER BY crossing_time", [EVENT + n])).rows.map((r: any) => r.rider_id - RIDER),
  };
  const begin = async (who: { call: typeof web }, n: number) => { const r = await who.call("PATCH", `/motos/${EVENT + n}`, { status: "in_progress" }); assert.equal(r.status, 200, JSON.stringify(r.body)); return Date.now(); };

  // 1. A race timed on a laptop can't be ended or changed from the website.
  let t = await begin(a, 1);
  assert.equal((await a.read(1, t + 1)).status, 200);
  await a.sync();
  const end = await web("PATCH", `/motos/${EVENT + 1}`, { status: "completed" });
  await a.sync();
  assert.equal(a.moto(1).status, "in_progress", "finishing on the website ended the race on the laptop timing it");
  assert.equal(end.status, 409);
  assert.equal(end.body.code, "race_run_elsewhere");
  for (const [method, p, body] of [["POST", `/motos/${EVENT + 1}/restart`], ["POST", `/motos/${EVENT + 1}/pause`], ["DELETE", `/motos/${EVENT + 1}`], ["POST", "/timing/manual-crossing", { motoId: EVENT + 1, riderId: RIDER + 2 }]] as const) {
    assert.equal((await web(method, p, body)).body?.code, "race_run_elsewhere", `${method} ${p}`);
  }
  console.log("ok - a race timed on a laptop can't be ended or changed from the website");

  // 2. Nor from another laptop. A read there isn't scored, and isn't lost.
  await b.sync();
  assert.equal((await b.call("PATCH", `/motos/${EVENT + 1}`, { status: "completed" })).body.code, "race_run_elsewhere");
  assert.equal((await b.call("GET", `/events/${EVENT}/motos`)).body.find((m: any) => m.id === EVENT + 1).runElsewhere.name.startsWith("another desktop"), true);
  assert.equal((await b.read(3, t + 60_000)).status, 409);
  assert.deepEqual(b.laps(1), [1]);
  await a.call("PATCH", `/motos/${EVENT + 1}`, { status: "completed" });
  await a.sync(); await b.sync();
  assert.equal((await cloud.moto(1)).status, "completed");
  assert.equal(b.moto(1).status, "completed");
  console.log("ok - another laptop can't change it either, and sees it finish");

  // 3. Taken over by the website while the laptop is offline: the laptop follows,
  //    and the laps it hadn't sent are listed, not lost and not scored.
  await begin(a, 2);
  await a.read(1, Date.now());
  await a.sync();
  assert.equal((await web("POST", `/motos/${EVENT + 2}/take-over`)).status, 200);
  await sleep(20);
  const offlineRead = Date.now() + 60_000;
  assert.equal((await a.read(2, offlineRead)).status, 200);
  assert.deepEqual(a.laps(2), [1, 2]);
  assert.equal((await web("POST", "/timing/manual-crossing", { motoId: EVENT + 2, riderId: RIDER + 3 })).status, 200);
  await a.sync();
  assert.deepEqual(await cloud.laps(2), [1, 3]);
  assert.deepEqual(a.laps(2), [1, 3]);
  assert.equal(a.moto(2).run_by, null);
  assert.equal(a.waiting(), 0, "nothing stuck");
  await web("PATCH", `/motos/${EVENT + 2}`, { status: "completed" });
  const listed = (await web("GET", `/motos/${EVENT + 2}/refused-reads`)).body;
  assert.deepEqual(listed.reads.map((r: any) => [r.riderId - RIDER, /wasn't running this race/.test(r.reason)]), [[2, true]]);
  await a.sync();
  assert.equal(a.moto(2).status, "completed");
  console.log("ok - after a take-over, the old laptop follows and its unsent laps are listed");

  // 4. A lap removed on the website goes away on the laptops too.
  const lap3 = (await pg.query("SELECT id FROM lap_crossings WHERE moto_id = $1 AND rider_id = $2", [EVENT + 2, RIDER + 3])).rows[0].id;
  assert.equal((await web("DELETE", `/timing/crossings/${lap3}`)).status, 200);
  await a.sync(); await b.sync();
  assert.deepEqual([a.laps(2), b.laps(2)], [[1], [1]]);
  console.log("ok - a lap removed on the website goes away on the laptops");

  // 5. Laptop B takes over without having seen A's latest laps: they arrive and are scored.
  await begin(a, 3); await a.sync(); await b.sync();
  await a.read(4, Date.now() + 5); await a.sync();
  assert.deepEqual(b.laps(3), []);
  assert.equal((await b.call("POST", `/motos/${EVENT + 3}/take-over`)).status, 200);
  assert.equal((await b.read(5, Date.now() + 10)).status, 200);
  await b.sync(); await sleep(1_300); await b.sync(); await a.sync();
  for (const laps of [await cloud.laps(3), a.laps(3), b.laps(3)]) assert.deepEqual(laps, [4, 5]);
  assert.deepEqual((await pg.query("SELECT rider_id, position FROM race_results WHERE moto_id = $1 ORDER BY rider_id", [EVENT + 3])).rows.map((r: any) => r.rider_id - RIDER), [4, 5]);
  assert.equal((await a.call("PATCH", `/motos/${EVENT + 3}`, { status: "completed" })).status, 409);
  console.log("ok - a laptop that takes over gets every lap so far and scores them");

  // 6. Two laptops start the same race while offline: the first to reach the website keeps it.
  await begin(a, 4); await begin(b, 4);
  await a.read(6, Date.now() + 5); await b.read(7, Date.now() + 5);
  await b.sync(); await a.sync(); await b.sync();
  for (const laps of [await cloud.laps(4), a.laps(4), b.laps(4)]) assert.deepEqual(laps, [7]);
  assert.equal(a.waiting() + b.waiting(), 0);
  assert.ok((await pg.query("SELECT 1 FROM refused_reads WHERE club_id = $1 AND tag = $2", [CLUB, tag(6)])).rows.length === 1);
  console.log("ok - two laptops starting the same race end up with one version");

  // 7. A restarted race is free: anyone can run it next.
  assert.equal((await b.call("POST", `/motos/${EVENT + 4}/restart`)).status, 200);
  await b.sync(); await a.sync();
  assert.deepEqual(await cloud.laps(4), []);
  assert.deepEqual(a.laps(4), []);
  await begin(a, 4); await a.sync(); await b.sync();
  assert.equal(b.moto(4).status, "in_progress");
  assert.equal((await b.call("POST", `/motos/${EVENT + 4}/pause`)).status, 409);
  console.log("ok - a restarted race can be run by anyone");

  // 8. Official results: the website is in charge again, without asking.
  await a.call("PATCH", `/motos/${EVENT + 4}`, { status: "completed" });
  await a.sync();
  assert.equal((await web("POST", `/motos/${EVENT + 4}/unfinalize`)).status, 409);
  assert.equal((await a.call("POST", `/motos/${EVENT + 4}/finalize`)).status, 200);
  await a.sync();
  assert.equal((await web("POST", `/motos/${EVENT + 4}/unfinalize`)).status, 200);
  await a.sync();
  assert.equal(a.moto(4).results_finalized_at, null);
  assert.equal((await a.call("POST", `/motos/${EVENT + 4}/finalize`)).status, 409);
  console.log("ok - once results are official, the website is in charge");

  // 9. The website's clock leaves a laptop's timed race alone.
  await web("PATCH", `/motos/${EVENT + 5}`, { timeLimitMs: 3_000, plusLaps: 0 });
  await a.sync(); await begin(a, 5); await a.sync();
  assert.equal((await cloud.moto(5)).status, "in_progress");
  await sleep(4_500);
  assert.equal((await cloud.moto(5)).time_expired_at, null);
  assert.ok(a.moto(5).time_expired_at);
  console.log("ok - the website's clock doesn't touch a race a laptop is timing");

  // 10. A desktop from before this (it sends no charge) can't write over a tracked race.
  const old = await web("POST", `/clubs/${CLUB}/desktop-push`, { motos: [{ id: EVENT + 5, event_id: EVENT, moto_number: 5, status: "completed" }] });
  assert.deepEqual([old.status, old.body.refusedRaces.map((r: any) => r.id)], [200, [EVENT + 5]]);
  assert.equal((await cloud.moto(5)).status, "in_progress");
  assert.equal((await web("POST", `/clubs/${CLUB}/desktop-push`, { motos: [{ id: EVENT + 6, event_id: EVENT, moto_number: 6, status: "in_progress", started_at: new Date().toISOString() }] })).body.refusedRaces.length, 0);
  assert.equal((await cloud.moto(6)).status, "in_progress");
  console.log("ok - older desktops keep working, but can't overwrite a race someone is running");

  // 11. A tag linked to its rider on the website during a laptop's race: laps already read find them.
  const strayTag = tag(99);
  await begin(b, 7);
  assert.equal((await b.call("POST", "/timing/active/crossing", { rfidNumber: strayTag, crossingTime: new Date(Date.now() + 5).toISOString() })).status, 200);
  await b.sync();
  await pg.query("INSERT INTO rfid_assignments (event_id, rider_id, rfid_number) VALUES ($1, $2, $3)", [EVENT, RIDER + 8, strayTag]);
  await b.sync(); await sleep(1_300); await b.sync();
  assert.deepEqual([b.laps(7), await cloud.laps(7)], [[8], [8]]);
  assert.equal((await pg.query("SELECT count(*)::int AS n FROM race_results WHERE moto_id = $1 AND rider_id = $2", [EVENT + 7, RIDER + 8])).rows[0].n, 1);
  console.log("ok - a tag linked on the website reaches the laps a laptop already read");
} catch (err) {
  failed = true;
  console.error("not ok -", err);
} finally {
  for (const close of closers) close();
  for (const c of children) c.kill();
  await cleanup().catch((err) => console.error("cleanup failed:", err.message));
  await pg.end();
  await sleep(300);
  for (const log of logs) fs.closeSync(log);
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* Windows can hold the folder a moment longer */ }
}
process.exit(failed ? 1 : 0);
