// Integration test (CI): laps survive the trip between the desktop and the website.
// Runs the real API (built), offline server, sync engine and reader-posting code
// against a throwaway Postgres and SQLite file.
//
// Guards three bugs found 2026-12-22:
//   1. a delayed read (a reader catching up after a dropout) renumbered the rider's
//      laps, and the next sync erased a real crossing on both sides;
//   2. a read that failed to save (database busy) was answered "refused" and thrown away;
//   3. any small change on the website rewrote the club's whole history on the
//      desktop in one write, freezing it for seconds during a race.
//
//   DATABASE_URL=postgres://postgres@127.0.0.1:5432/<throwaway> <node 20 or Electron as Node> \
//     --import <tsx loader> scripts/ci/desktop-sync-laps.mts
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
  console.error("desktop-sync-laps: DATABASE_URL must be a throwaway local database");
  process.exit(2);
}
const freePort = () => new Promise<number>((resolve) => {
  const s = createServer();
  s.listen(0, "127.0.0.1", () => { const { port } = s.address() as { port: number }; s.close(() => resolve(port)); });
});
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Reserved ids, clear of what a dev or CI database hands out.
const CLUB = 986_001, EVENT = 986_100, MOTO = 986_100, RIDER = 986_000, UNLINKED = 986_002;
const SEASON_EVENTS = 8, SEASON_RIDERS = 300;
const tag = (n: number) => `9abc${String(n).padStart(4, "0")}`;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rm-sync-laps-"));
const sqliteFile = path.join(dir, "desktop.db");
const pg = new Client({ connectionString: databaseUrl });
await pg.connect();
const apiLog = fs.openSync(path.join(dir, "api.log"), "w");
const localLog = fs.openSync(path.join(dir, "local.log"), "w");
const children: ChildProcess[] = [];
let engine: any, desk: any;
let failed = false;

const cleanup = async () => {
  for (const t of ["lap_crossings", "race_results", "checkins", "motos", "registrations", "rfid_assignments"]) {
    await pg.query(`DELETE FROM ${t} WHERE event_id BETWEEN $1 AND $2`, [EVENT, EVENT + 50]);
  }
  await pg.query("DELETE FROM events WHERE id BETWEEN $1 AND $2", [EVENT, EVENT + 50]);
  await pg.query("DELETE FROM riders WHERE id BETWEEN $1 AND $2", [RIDER, RIDER + 5_000]);
  await pg.query("DELETE FROM trackr_transponders WHERE transponder_number LIKE '9abc%'");
  await pg.query("DELETE FROM trackr_readers WHERE machine_id = 'CI-986'");
  await pg.query("DELETE FROM users WHERE club_id IN ($1, $1 + 1)", [CLUB]);
  await pg.query("DELETE FROM clubs WHERE id IN ($1, $1 + 1)", [CLUB]);
};

const realLog = console.log;
try {
  await cleanup();
  const password = randomBytes(9).toString("hex");
  const start = Date.now() - 6 * 60_000;
  await pg.query("INSERT INTO clubs (id, name, state) VALUES ($1, 'CI Laps Club', 'UT')", [CLUB]);
  await pg.query("INSERT INTO users (email, name, role, club_id, password_hash) VALUES ('ci-laps@example.test', 'CI', 'club_organizer', $1, $2)", [CLUB, bcrypt.hashSync(password, 4)]);
  await pg.query("INSERT INTO clubs (id, name, state) VALUES ($1, 'CI Other Club', 'UT')", [CLUB + 1]);
  await pg.query("INSERT INTO users (email, name, role, club_id, password_hash) VALUES ('ci-other@example.test', 'CI', 'club_organizer', $1, $2)", [CLUB + 1, bcrypt.hashSync(password, 4)]);
  await pg.query("INSERT INTO riders (id, first_name, last_name) SELECT $1::int + g, 'R' || g, 'T' FROM generate_series(1, 600) g", [RIDER]);
  // A season of history: 8 races, 300 entries each, two motos of 8 laps per rider.
  await pg.query("INSERT INTO events (id, club_id, name, date, state, status) SELECT $1::int + g, $2, 'Race ' || g, '2026-0' || g || '-10', 'UT', 'completed' FROM generate_series(1, $3::int) g", [EVENT, CLUB, SEASON_EVENTS]);
  await pg.query("INSERT INTO registrations (event_id, rider_id, race_class, status, payment_status) SELECT $1::int + e, $2::int + r, 'C' || (r % 20), 'confirmed', 'paid' FROM generate_series(1, $3::int) e, generate_series(1, $4::int) r", [EVENT, RIDER, SEASON_EVENTS, SEASON_RIDERS]);
  await pg.query("INSERT INTO motos (id, event_id, name, type, race_class, moto_number, status, started_at) SELECT $1::int + e * 100 + m * 2 + k, $1::int + e, 'M', 'moto', 'C' || m, k + 1, 'completed', '2026-01-01' FROM generate_series(1, $2::int) e, generate_series(0, 19) m, generate_series(0, 1) k", [EVENT, SEASON_EVENTS]);
  await pg.query("INSERT INTO lap_crossings (event_id, moto_id, rider_id, rfid_number, crossing_time, lap_number, lap_time_ms) SELECT $1::int + e, $1::int + e * 100 + (r % 20) * 2 + k, $2::int + r, 'h' || r, '2026-01-01'::timestamptz + (l * 100) * interval '1 second', l, 100000 FROM generate_series(1, $3::int) e, generate_series(1, $4::int) r, generate_series(0, 1) k, generate_series(1, 8) l", [EVENT, RIDER, SEASON_EVENTS, SEASON_RIDERS]);
  // Today's race, running.
  await pg.query("INSERT INTO events (id, club_id, name, date, state, status) VALUES ($1, $2, 'Today', $3, 'UT', 'race_day')", [EVENT, CLUB, new Date().toISOString().slice(0, 10)]);
  await pg.query("INSERT INTO registrations (event_id, rider_id, race_class, status, payment_status, mylaps_transponder_number) SELECT $1, $2::int + g, 'Open', 'confirmed', 'paid', '9abc' || lpad(g::text, 4, '0') FROM generate_series(1, 200) g WHERE g <> 2", [EVENT, RIDER]);
  await pg.query("INSERT INTO motos (id, event_id, name, type, race_class, moto_number, status, started_at) VALUES ($1, $1, 'Moto 1', 'moto', 'Open', 1, 'in_progress', $2)", [MOTO, new Date(start).toISOString()]);
  await pg.query("INSERT INTO trackr_readers (machine_id, status) VALUES ('CI-986', 'active')");
  await pg.query("INSERT INTO trackr_transponders (transponder_number) SELECT '9abc' || lpad(g::text, 4, '0') FROM generate_series(1, 200) g");

  const apiPort = await freePort(), localPort = await freePort();
  const api = `http://127.0.0.1:${apiPort}`, local = `http://127.0.0.1:${localPort}`;
  const { ELECTRON_RUN_AS_NODE: _e, ...plainEnv } = process.env;
  children.push(spawn(process.env.API_NODE ?? process.execPath, [path.join(root, "artifacts/api-server/dist/index.mjs")], {
    cwd: dir, env: { ...plainEnv, PORT: String(apiPort), NODE_ENV: "development", SESSION_SECRET: randomBytes(32).toString("hex") }, stdio: ["ignore", apiLog, apiLog],
  }));
  children.push(spawn(process.execPath, [...process.execArgv, path.join(root, "artifacts/local-server/src/index.ts")], {
    cwd: dir, env: { ...process.env, PORT: String(localPort), SQLITE_FILE: sqliteFile, CLOUD_URL: api, CLUB_ID: "", CLOUD_EMAIL: "", CLOUD_PASSWORD: "", SYNC_TOKEN: "" }, stdio: ["ignore", localLog, localLog],
  }));
  for (const [name, url] of [["API", api], ["offline server", local]]) {
    const deadline = Date.now() + 60_000;
    while (!(await fetch(`${url}/api/healthz`).then((r) => r.ok, () => false))) {
      if (Date.now() > deadline) throw new Error(`the ${name} did not start:\n${fs.readFileSync(path.join(dir, name === "API" ? "api.log" : "local.log"), "utf8").slice(-2500)}`);
      await sleep(200);
    }
  }

  const { SyncEngine } = await import(pathToFileURL(path.join(root, "artifacts/desktop/src/sync-engine.ts")).href);
  const { postCrossingToLocalServer, pendingCrossingCount } = await import(pathToFileURL(path.join(root, "artifacts/desktop/src/crossing-post.ts")).href);
  engine = new SyncEngine({ dbPath: sqliteFile, cloudUrl: api, clubId: String(CLUB), email: "ci-laps@example.test", password });
  desk = new Database(sqliteFile);
  desk.pragma("busy_timeout = 5000");
  const sync = async () => { assert.ok(await engine.flush() !== false, `sync failed: ${engine.getState().lastError}`); assert.equal(engine.getState().status, "idle", engine.getState().lastError ?? ""); };

  // How long the app (which also handles the readers) stands still.
  let worst = 0, last = Date.now();
  setInterval(() => { const now = Date.now(); worst = Math.max(worst, now - last - 10); last = now; }, 10).unref();
  const stall = async (work: () => Promise<void>) => { await sleep(50); worst = 0; await work(); await sleep(50); return worst; };

  const first = await stall(sync);
  assert.equal(desk.prepare("SELECT COUNT(*) AS n FROM lap_crossings").get().n, SEASON_EVENTS * SEASON_RIDERS * 16);

  const post = (n: number, at: Date) => new Promise<void>((resolve) => {
    postCrossingToLocalServer({ port: localPort }, { tag: tag(n), fieldName: "transponder", crossingTime: at, receivedAtUtc: new Date().toISOString(), source: "active_transponder", machineId: "CI-986" });
    const wait = () => (pendingCrossingCount() === 0 ? setTimeout(resolve, 150) : setTimeout(wait, 50));
    setTimeout(wait, 50);
  });
  const at = (seconds: number) => new Date(start + seconds * 1000);
  const seconds = (rows: any[]) => rows.map((r) => [r.lap_number, Math.round((new Date(r.crossing_time).getTime() - start) / 1000)]);
  const both = async (n: number) => ({
    desktop: seconds(desk.prepare("SELECT * FROM lap_crossings WHERE moto_id = ? AND rfid_number = ? ORDER BY crossing_time").all(MOTO, tag(n))),
    website: seconds((await pg.query("SELECT * FROM lap_crossings WHERE moto_id = $1 AND rfid_number = $2 ORDER BY crossing_time", [MOTO, tag(n)])).rows),
  });

  // 1. A delayed read.
  await post(1, at(60)); await post(1, at(180)); await sync(); await sync();
  await post(1, at(120)); await sync(); await sync();
  await post(1, at(240)); await sync(); await sync();
  const laps = [[1, 60], [2, 120], [3, 180], [4, 240]];
  assert.deepEqual(await both(1), { desktop: laps, website: laps });
  const lapTimes = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);
  assert.deepEqual(lapTimes(desk.prepare("SELECT lap_times FROM race_results WHERE moto_id = ? AND rider_id = ?").get(MOTO, RIDER + 1).lap_times), [60000, 60000, 60000, 60000]);
  assert.deepEqual(lapTimes((await pg.query("SELECT lap_times FROM race_results WHERE moto_id = $1 AND rider_id = $2", [MOTO, RIDER + 1])).rows[0].lap_times), [60000, 60000, 60000, 60000]);
  realLog("ok - a delayed read keeps every lap on the desktop and the website");

  // 2. A tag linked to its rider after it was read: the website learns whose laps they are.
  await post(2, at(70)); await sync();
  desk.prepare("UPDATE lap_crossings SET rider_id = ? WHERE moto_id = ? AND rfid_number = ?").run(UNLINKED, MOTO, tag(2));
  await sync(); await sync();
  assert.equal((await pg.query("SELECT rider_id FROM lap_crossings WHERE moto_id = $1 AND rfid_number = $2", [MOTO, tag(2)])).rows[0].rider_id, UNLINKED);
  assert.equal(desk.prepare("SELECT rider_id FROM lap_crossings WHERE moto_id = ? AND rfid_number = ?").get(MOTO, tag(2)).rider_id, UNLINKED);
  realLog("ok - linking a tag after it was read reaches the website");

  // 3. An id already used by another crossing on the website: both are kept, once.
  await post(3, at(80));
  const clash = desk.prepare("SELECT id FROM lap_crossings WHERE moto_id = ? AND rfid_number = ?").get(MOTO, tag(3)).id;
  await pg.query("INSERT INTO lap_crossings (id, event_id, moto_id, rider_id, rfid_number, crossing_time, lap_number, lap_time_ms) VALUES ($1, $2, $2, $3, $4, $5, 1, 90000)", [clash, EVENT, RIDER + 4, tag(4), at(90).toISOString()]);
  await pg.query("SELECT setval(pg_get_serial_sequence('lap_crossings', 'id'), (SELECT MAX(id) FROM lap_crossings))");
  await sync(); await sync(); await sync();
  assert.deepEqual(await both(3), { desktop: [[1, 80]], website: [[1, 80]] });
  assert.deepEqual(await both(4), { desktop: [[1, 90]], website: [[1, 90]] });
  realLog("ok - two crossings with the same id are both kept, once each");

  // 4. The database busy for longer than the server waits: the read is retried, not dropped.
  desk.exec("BEGIN IMMEDIATE");
  const reading = post(5, at(100));
  await sleep(4_000);
  desk.exec("COMMIT");
  await reading; await sleep(1_500);
  assert.equal((await both(5)).desktop.length, 1, "a read made while the database was busy was lost");
  realLog("ok - a read made while the database is busy is saved afterwards");

  // 5. A change on the website during the race doesn't stop the app.
  await sync();
  let midRace = 0;
  for (let k = 0; k < 3; k++) {
    await pg.query("INSERT INTO registrations (event_id, rider_id, race_class, status, payment_status) VALUES ($1, $2, 'Open', 'confirmed', 'paid')", [EVENT, RIDER + 300 + k]);
    midRace = Math.max(midRace, await stall(sync));
  }
  assert.equal(desk.prepare("SELECT COUNT(*) AS n FROM registrations WHERE event_id = ?").get(EVENT).n, 202);
  realLog(`   longest pause: first sync ${first} ms, website change mid-race ${midRace} ms`);
  assert.ok(midRace < 1_500, `a website change paused the app for ${midRace} ms`);
  realLog("ok - a website change mid-race doesn't freeze the app");

  // 6. The app is killed while reads are on their way: sent again at the next start.
  const logDir = path.join(dir, "race-reads"), child = path.join(dir, "crash.mts");
  const file = (f: string) => JSON.stringify(pathToFileURL(path.join(root, "artifacts/desktop/src", f)).href);
  fs.writeFileSync(child, `
    import { postCrossingToLocalServer, useReadLog } from ${file("crossing-post.ts")};
    import { ReadLog } from ${file("read-log.ts")};
    useReadLog(new ReadLog(${JSON.stringify(logDir)}));
    for (const [n, at] of ${JSON.stringify([10, 11, 12].map((n) => [n, at(10 + n).toISOString()]))}) {
      postCrossingToLocalServer({ port: 9 }, { tag: "9abc" + String(n).padStart(4, "0"), fieldName: "transponder", crossingTime: new Date(at), receivedAtUtc: at, source: "active_transponder", machineId: "CI-986" });
    }
    process.kill(process.pid, "SIGKILL");
  `);
  await new Promise((resolve) => spawn(process.execPath, [...process.execArgv, child], { stdio: "ignore", env: process.env }).once("exit", resolve));
  const { resendUnansweredReads, useReadLog } = await import(pathToFileURL(path.join(root, "artifacts/desktop/src/crossing-post.ts")).href);
  const { ReadLog } = await import(pathToFileURL(path.join(root, "artifacts/desktop/src/read-log.ts")).href);
  const log = new ReadLog(logDir);
  useReadLog(log);
  assert.equal(resendUnansweredReads({ port: localPort }), 3);
  while (pendingCrossingCount() > 0) await sleep(50);
  await sync();
  for (const n of [10, 11, 12]) assert.deepEqual(await both(n), { desktop: [[1, 10 + n]], website: [[1, 10 + n]] });
  assert.equal(resendUnansweredReads({ port: localPort }), 0);
  log.close();
  useReadLog(null);
  realLog("ok - reads on their way when the app is killed are saved at the next start, at their own times");

  // 7. A read that reaches the website after the race ended is kept, and added by the organizer.
  await pg.query("UPDATE motos SET status = 'completed', completed_at = now() WHERE id = $1", [MOTO]);
  const signIn = async (email: string) => {
    const res = await fetch(`${api}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
    assert.equal(res.status, 200);
    return (res.headers.getSetCookie() ?? []).map((c) => c.split(";")[0]).join("; ");
  };
  const ask = async (cookie: string, method: string, p: string) => {
    const res = await fetch(`${api}/api/motos/${MOTO}/refused-reads${p}`, { method, headers: { cookie, origin: api } });
    return { status: res.status, body: (await res.json()) as any };
  };
  const organizer = await signIn("ci-laps@example.test"), stranger = await signIn("ci-other@example.test");
  const late = await fetch(`${api}/api/timing/active/crossing?clubId=${CLUB}`, { method: "POST", headers: { "content-type": "application/json", cookie: organizer, origin: api }, body: JSON.stringify({ transponder: tag(10), crossingTime: at(140).toISOString(), receivedAtUtc: at(140).toISOString(), source: "active_transponder", machineId: "CI-986" }) });
  assert.equal(late.status, 409, await late.text());
  await sleep(300);
  const listed = await ask(organizer, "GET", "");
  assert.equal(listed.body.missed, 1, JSON.stringify(listed.body));
  const readId = listed.body.reads[0].id;
  assert.equal((await ask("", "GET", "")).status, 401);
  assert.equal((await ask(stranger, "GET", "")).status, 404);
  assert.equal((await ask(stranger, "POST", `/${readId}/add`)).status, 404);
  // Two people press Add at once: one lap.
  const presses = await Promise.all([ask(organizer, "POST", `/${readId}/add`), ask(organizer, "POST", `/${readId}/add`)]);
  assert.deepEqual(presses.map((p) => p.status).sort(), [200, 409], JSON.stringify(presses));
  await sync(); await sync();
  assert.deepEqual(await both(10), { desktop: [[1, 20], [2, 140]], website: [[1, 20], [2, 140]] });
  assert.equal((await ask(organizer, "GET", "")).body.missed, 0);
  realLog("ok - a read refused by the website can be added as a lap, once, by its own club");
} catch (err) {
  failed = true;
  console.error("not ok -", err);
  const errors = fs.readFileSync(path.join(dir, "api.log"), "utf8").split("\n").filter((l) => /"message"|caused by|"detail"/.test(l));
  if (errors.length) console.error(`--- API errors ---\n${errors.slice(-8).join("\n").slice(0, 3000)}`);
} finally {
  engine?.destroy?.();
  desk?.close();
  for (const c of children) c.kill();
  await cleanup().catch((err) => console.error("cleanup failed:", err.message));
  await pg.end();
  await sleep(300);
  fs.closeSync(apiLog);
  fs.closeSync(localLog);
  fs.rmSync(dir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
