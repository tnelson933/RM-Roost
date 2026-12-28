// Integration test (CI): a handheld scanner that had no service sends its scans later,
// with their original times. They count in the race that was running when they were
// scanned, even if it has finished since, and never in the race or practice running
// when they arrive. Official results don't change by themselves.
//
//   DATABASE_URL=postgres://postgres@127.0.0.1:5432/<throwaway> node scripts/ci/late-handheld-scans.mjs
// Needs the built API (artifacts/api-server/dist). Refuses non-local databases.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const need = (pkg) => createRequire(path.join(root, pkg, "package.json"));
const { Client } = need("lib/db")("pg");
const bcrypt = need("artifacts/local-server")("bcryptjs");
const databaseUrl = process.env.DATABASE_URL ?? "";
if (!["localhost", "127.0.0.1"].includes(databaseUrl && new URL(databaseUrl).hostname)) {
  console.error("late-handheld-scans: DATABASE_URL must be a throwaway local database");
  process.exit(2);
}
const freePort = () => new Promise((resolve) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => resolve(port)); }); });

// Reserved ids, clear of the other CI tests.
const CLUB = 987_001, EVENT = 987_100, RIDER = 987_000, HANDHELD = 987_010, FIXED = 987_011;
const M1 = EVENT + 1, M2 = EVENT + 2;
const tag = (n) => `e20098700000000000000${String(n).padStart(3, "0")}`;
const token = randomBytes(12).toString("hex"), fixedToken = randomBytes(12).toString("hex"), password = randomBytes(9).toString("hex");
const minutesAgo = (m) => new Date(Date.now() - m * 60_000);

const pg = new Client({ connectionString: databaseUrl });
await pg.connect();
const cleanup = async () => {
  await pg.query("DELETE FROM practice_crossings WHERE session_id IN (SELECT id FROM practice_sessions WHERE club_id = $1)", [CLUB]);
  await pg.query("DELETE FROM practice_sessions WHERE club_id = $1", [CLUB]);
  for (const t of ["event_reader_assignments", "race_gas_credits", "split_crossings", "lap_crossings", "race_results", "checkins", "motos", "registrations", "rfid_assignments", "event_publication"]) await pg.query(`DELETE FROM ${t} WHERE event_id = $1`, [EVENT]);
  for (const t of ["refused_reads", "readers", "users", "events"]) await pg.query(`DELETE FROM ${t} WHERE club_id = $1`, [CLUB]);
  await pg.query("DELETE FROM riders WHERE id BETWEEN $1 AND $2", [RIDER, RIDER + 9]);
  await pg.query("DELETE FROM clubs WHERE id = $1", [CLUB]);
};

let api, log = "", failed = false;
try {
  await cleanup();
  await pg.query("INSERT INTO clubs (id, name, state) VALUES ($1, 'CI Late Scans', 'UT')", [CLUB]);
  await pg.query("INSERT INTO users (email, name, role, club_id, password_hash) VALUES ('ci-late@example.test', 'CI', 'club_organizer', $1, $2)", [CLUB, bcrypt.hashSync(password, 4)]);
  await pg.query("INSERT INTO events (id, club_id, name, date, state, status) VALUES ($1, $2, 'Today', $3, 'UT', 'race_day')", [EVENT, CLUB, new Date().toISOString().slice(0, 10)]);
  for (const n of [1, 2]) {
    await pg.query("INSERT INTO riders (id, first_name, last_name) VALUES ($1, $2, 'T')", [RIDER + n, `R${n}`]);
    await pg.query("INSERT INTO registrations (event_id, rider_id, race_class, status, payment_status) VALUES ($1, $2, 'Open', 'confirmed', 'paid')", [EVENT, RIDER + n]);
    await pg.query("INSERT INTO rfid_assignments (event_id, rider_id, rfid_number) VALUES ($1, $2, $3)", [EVENT, RIDER + n, tag(n)]);
    await pg.query("INSERT INTO motos (id, event_id, name, type, race_class, moto_number, lineup) VALUES ($1, $2, $3, 'moto', 'Open', $4, $5)", [EVENT + n, EVENT, `Moto ${n}`, n, JSON.stringify([1, 2].map((r) => ({ riderId: RIDER + r })))]);
  }
  await pg.query("INSERT INTO readers (id, club_id, name, type, token, connection) VALUES ($1, $2, 'Handheld', 'rfid', $3, 'hand_scanner'), ($4, $2, 'Fixed', 'rfid', $5, NULL)", [HANDHELD, CLUB, token, FIXED, fixedToken]);
  await pg.query("INSERT INTO event_reader_assignments (event_id, reader_id, role) VALUES ($1, $2, 'finish')", [EVENT, HANDHELD]);

  const port = await freePort(), base = `http://127.0.0.1:${port}`;
  api = spawn(process.execPath, [path.join(root, "artifacts/api-server/dist/index.mjs")], { env: { ...process.env, PORT: String(port), NODE_ENV: "development", SESSION_SECRET: randomBytes(32).toString("hex") }, stdio: ["ignore", "pipe", "pipe"] });
  for (const s of [api.stdout, api.stderr]) s.on("data", (d) => { log = (log + d).slice(-4000); });
  const deadline = Date.now() + 60_000;
  while (!(await fetch(`${base}/api/healthz`).then((r) => r.ok, () => false))) {
    if (Date.now() > deadline) throw new Error(`the API did not start:\n${log}`);
    await new Promise((r) => setTimeout(r, 200));
  }
  const post = async (method, p, body, cookie = "") => {
    const res = await fetch(`${base}/api${p}`, { method, headers: { "content-type": "application/json", cookie, origin: base }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: await res.json().catch(() => null), res };
  };
  const login = await post("POST", "/auth/login", { email: "ci-late@example.test", password });
  assert.equal(login.status, 200, JSON.stringify(login.body));
  const cookie = login.res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  const web = (method, p, body) => post(method, p, body, cookie);
  const scan = (n, at, t = token) => post("POST", `/timing/readers/${t}/crossing`, { rfidNumber: tag(n), crossingTime: at.toISOString(), eventId: EVENT, source: "hand_scanner" });
  const laps = async (moto) => (await pg.query("SELECT rider_id, lap_number, lap_time_ms, crossing_time FROM lap_crossings WHERE moto_id = $1 ORDER BY rider_id, crossing_time", [moto])).rows.map((r) => [r.rider_id - RIDER, r.lap_number, Math.round(r.lap_time_ms / 60_000)]);
  const places = async (moto) => (await pg.query("SELECT rider_id, position, lap_times FROM race_results WHERE moto_id = $1 ORDER BY position", [moto])).rows.map((r) => [r.rider_id - RIDER, (typeof r.lap_times === "string" ? JSON.parse(r.lap_times) : r.lap_times).length]);

  // Moto 1 started 20 minutes ago. Rider 1 got laps in; the handheld then lost service.
  assert.equal((await web("PATCH", `/motos/${M1}`, { status: "in_progress" })).status, 200);
  await pg.query("UPDATE motos SET started_at = $2 WHERE id = $1", [M1, minutesAgo(20)]);
  assert.equal((await scan(1, minutesAgo(18))).body.ok, true);
  assert.equal((await scan(2, minutesAgo(17))).body.ok, true);
  assert.equal((await scan(1, minutesAgo(14))).body.ok, true);
  assert.equal((await web("PATCH", `/motos/${M1}`, { status: "completed" })).status, 200);
  assert.deepEqual(await places(M1), [[1, 2], [2, 1]]);

  // 1. Back in service: rider 2's two missing laps count at the time they were scanned.
  const late = [minutesAgo(15), minutesAgo(12)];
  for (const at of late) { const r = await scan(2, at); assert.deepEqual([r.status, r.body.ok], [200, true], JSON.stringify(r.body)); assert.match(r.body.message, /recorded in Moto 1/); }
  assert.deepEqual(await laps(M1), [[1, 1, 2], [1, 2, 4], [2, 1, 3], [2, 2, 2], [2, 3, 3]]);
  assert.deepEqual(await places(M1), [[2, 3], [1, 2]]);
  console.log("ok - late scans count in the finished race at their own times, and places follow");

  // 2. Sent twice (the answer was lost): still one lap.
  assert.equal((await scan(2, late[0])).body.ok, true);
  assert.equal((await laps(M1)).length, 5);
  console.log("ok - a scan sent again isn't a second lap");

  // 3. The next race is running when a scan from the last one arrives.
  assert.equal((await web("PATCH", `/motos/${M2}`, { status: "in_progress" })).status, 200);
  assert.match((await scan(1, minutesAgo(10))).body.message, /recorded in Moto 1/);
  assert.deepEqual(await laps(M2), []);
  assert.match((await scan(1, new Date())).body.message, /^Lap 1 recorded$/);
  assert.equal((await laps(M2)).length, 1);
  assert.equal((await laps(M1)).length, 6);
  console.log("ok - the race running now gets only its own scans");
  assert.equal((await web("PATCH", `/motos/${M2}`, { status: "completed" })).status, 200);

  // 4. Nor does a practice running when it arrives.
  await pg.query("INSERT INTO practice_sessions (club_id, name, status, started_at) VALUES ($1, 'Practice', 'active', now())", [CLUB]);
  assert.match((await scan(2, minutesAgo(8))).body.message, /recorded in Moto 1/);
  assert.equal((await pg.query("SELECT count(*)::int AS n FROM practice_crossings WHERE session_id IN (SELECT id FROM practice_sessions WHERE club_id = $1)", [CLUB])).rows[0].n, 0);
  await pg.query("DELETE FROM practice_sessions WHERE club_id = $1", [CLUB]);
  console.log("ok - a late race scan isn't a practice lap");

  // A handheld at a split adds segment times, never laps.
  const lapsBefore = (await laps(M1)).length;
  await pg.query("UPDATE event_reader_assignments SET role = 'split', sequence = 1 WHERE event_id = $1", [EVENT]);
  assert.match((await scan(2, minutesAgo(9))).body.message, /recorded in Moto 1/);
  await pg.query("UPDATE event_reader_assignments SET role = 'finish', sequence = NULL WHERE event_id = $1", [EVENT]);
  assert.deepEqual((await pg.query("SELECT moto_id, rider_id FROM split_crossings WHERE event_id = $1", [EVENT])).rows, [{ moto_id: M1, rider_id: RIDER + 2 }]);
  assert.equal((await laps(M1)).length, lapsBefore);
  console.log("ok - a late scan at a split is a segment time, not a lap");

  // 5. Official results stay as they are; the organizer sees the scan and can add it.
  assert.equal((await web("POST", `/motos/${M1}/finalize`)).status, 200);
  const before = await places(M1);
  const official = await scan(1, minutesAgo(6));
  assert.deepEqual([official.status, official.body.ok], [409, false]);
  assert.match(official.body.message, /official/);
  assert.deepEqual(await places(M1), before);
  let listed;
  for (let i = 0; i < 20 && !(listed?.reads.length); i++) { await new Promise((r) => setTimeout(r, 100)); listed = (await web("GET", `/motos/${M1}/refused-reads`)).body; }
  assert.deepEqual([listed.missed, listed.reads.map((r) => [r.riderId - RIDER, r.cannotAdd])], [1, [[1, null]]]);
  assert.equal((await web("POST", `/motos/${M1}/refused-reads/${listed.reads[0].id}/add`)).status, 200);
  assert.equal((await laps(M1)).filter(([r]) => r === 1).length, 4);
  console.log("ok - official results don't change by themselves; the scan waits for the organizer");

  // A reader works a race only while the event's dates are live, whether or not anyone closes it.
  const day = (n) => new Date(Date.now() + n * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Denver" });
  const setDates = (from, to) => pg.query("UPDATE events SET date = $2, end_date = $3 WHERE id = $1", [EVENT, from, to]);
  const shown = async () => { const { body } = await post("GET", `/timing/readers/${token}/scanner`); return [body.placements.length, body.races.length]; };
  const offered = async () => [(await web("GET", "/readers/hand-scanners")).body[0].placements.length, (await web("GET", "/readers/hand-scanners/races")).body.length];
  assert.deepEqual([await shown(), await offered()], [[1, 1], [1, 1]], "today");
  await setDates(day(-2), day(0));
  assert.deepEqual([await shown(), await offered()], [[1, 1], [1, 1]], "last day of three");
  await setDates(day(5), null);
  assert.deepEqual([await shown(), await offered()], [[0, 1], [1, 1]], "next week: listed with its date, not worked yet");
  await setDates(day(-1), null);
  assert.deepEqual([await shown(), await offered()], [[0, 0], [0, 0]], "yesterday, never closed");
  await setDates(day(0), null);
  console.log("ok - a race shows on the reader only while its dates are live");

  // 6. A scan from before the race, and readers run by RM Connect, are handled as before.
  assert.equal((await scan(1, minutesAgo(30))).status, 422);
  assert.equal((await scan(1, minutesAgo(16), fixedToken)).status, 422);
  console.log("ok - other scans and readers are handled as before");
} catch (err) {
  failed = true;
  console.error("not ok -", err, "\n--- API log ---\n", log);
} finally {
  api?.kill();
  await cleanup().catch((err) => console.error("cleanup failed:", err.message));
  await pg.end();
}
process.exit(failed ? 1 : 0);
