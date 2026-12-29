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
const ENDURO = EVENT + 50, T1 = ENDURO + 1, T2 = ENDURO + 2;
const tag = (n) => `e20098700000000000000${String(n).padStart(3, "0")}`;
const token = randomBytes(12).toString("hex"), fixedToken = randomBytes(12).toString("hex"), password = randomBytes(9).toString("hex");
const minutesAgo = (m) => new Date(Date.now() - m * 60_000);

const pg = new Client({ connectionString: databaseUrl });
await pg.connect();
const cleanup = async () => {
  await pg.query("DELETE FROM practice_crossings WHERE session_id IN (SELECT id FROM practice_sessions WHERE club_id = $1)", [CLUB]);
  await pg.query("DELETE FROM practice_sessions WHERE club_id = $1", [CLUB]);
  for (const t of ["event_reader_assignments", "enduro_checkpoint_arrivals", "enduro_time_checks", "team_members", "race_gas_credits", "split_crossings", "lap_crossings", "race_results", "checkins", "motos", "registrations", "rfid_assignments", "event_publication"]) await pg.query(`DELETE FROM ${t} WHERE event_id = ANY($1)`, [[EVENT, ENDURO]]);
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
  // The handheld's rider list: who each tag is, for the race it's on and no other.
  await pg.query("UPDATE registrations SET bib_number = '45' WHERE event_id = $1 AND rider_id = $2", [EVENT, RIDER + 1]);
  const riders = (t, e) => fetch(`${base}/api/timing/readers/${t}/riders?eventId=${e}`);
  const riderList = await riders(token, EVENT);
  assert.deepEqual((await riderList.json()).riders, [
    { id: RIDER + 1, name: "R1 T", bib: "45", raceClass: "Open", tags: [tag(1)] },
    { id: RIDER + 2, name: "R2 T", bib: null, raceClass: "Open", tags: [tag(2)] },
  ]);
  assert.equal((await fetch(riderList.url, { headers: { "if-none-match": riderList.headers.get("etag"), "cache-control": "max-age=0" } })).status, 304);
  assert.deepEqual([(await riders(token, ENDURO)).status, (await riders(fixedToken, EVENT)).status, (await riders("nope", EVENT)).status], [403, 404, 404]);
  console.log("ok - a handheld gets the riders and tags of its own live race only");

  // A tag nobody has: the volunteer's note reaches the organizer, who gives the tag to a rider.
  const jot = (body, t = token) => post("POST", `/timing/readers/${t}/tag-notes`, { eventId: EVENT, tag: tag(77).toUpperCase(), scannedAt: minutesAgo(3).toISOString(), ...body });
  const jotted = async () => (await web("GET", `/events/${EVENT}/tag-notes`)).body.map((n) => [n.tag, n.riderNumber, n.note, n.handled, n.rider?.name ?? null]);
  assert.deepEqual([(await jot({ riderNumber: "2" })).status, (await jot({ riderNumber: "2", note: " Blue bike, orange helmet " })).status], [200, 200]);
  assert.deepEqual(await jotted(), [[tag(77).toUpperCase(), "2", "Blue bike, orange helmet", false, null]]);
  assert.equal((await web("POST", "/rfid", { riderId: RIDER + 2, rfidNumber: tag(77).toUpperCase(), eventId: EVENT })).status, 201);
  assert.equal((await jotted())[0][4], "R2 T");
  assert.equal((await web("POST", "/rfid", { riderId: RIDER + 2, rfidNumber: tag(2), eventId: EVENT })).status, 201);
  assert.deepEqual([(await jot({ note: "x" }, fixedToken)).status, (await jot({ note: "x", eventId: ENDURO })).status, (await post("GET", `/events/${EVENT}/tag-notes`)).status], [404, 403, 401]);
  const offeredRiders = async () => (await web("GET", `/events/${EVENT}/tag-notes/riders`)).body.map((r) => [r.name, r.bib, r.scanned]);
  assert.deepEqual(await offeredRiders(), [["R1 T", "45", true], ["R2 T", null, true]]);
  await pg.query("INSERT INTO riders (id, first_name, last_name) VALUES ($1, 'R3', 'T')", [RIDER + 3]);
  await pg.query("INSERT INTO registrations (event_id, rider_id, race_class, status, payment_status) VALUES ($1, $2, 'Open', 'confirmed', 'paid')", [EVENT, RIDER + 3]);
  assert.deepEqual((await offeredRiders()).at(-1), ["R3 T", null, false]);
  // A group race: every member's tag shows the team's name on the handheld.
  const { rows: [{ id: teamEntry }] } = await pg.query("UPDATE registrations SET team_name = 'Mud Hens', bib_number = '9' WHERE event_id = $1 AND rider_id = $2 RETURNING id", [EVENT, RIDER + 3]);
  await pg.query("INSERT INTO team_members (event_id, registration_id, position, first_name, last_name, rfid_number) VALUES ($1, $2, 1, 'A', 'A', $3), ($1, $2, 2, 'B', 'B', $4)", [EVENT, teamEntry, tag(55).toUpperCase(), tag(56)]);
  assert.deepEqual((await (await riders(token, EVENT)).json()).riders.at(-1), { id: RIDER + 3, name: "Mud Hens", bib: "9", raceClass: "Open", tags: [tag(55), tag(56)] });
  await pg.query("DELETE FROM team_members WHERE event_id = $1", [EVENT]);
  assert.equal((await jot({})).status, 200);
  assert.deepEqual(await jotted(), []);
  console.log("ok - a note about a tag nobody has reaches the organizer, and only from a reader on that race");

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

  // ── Enduro tests: a handheld at the start, another at the finish ──
  await pg.query("INSERT INTO events (id, club_id, name, date, state, status, race_style) VALUES ($1, $2, 'Enduro', $3, 'UT', 'race_day', 'enduro')", [ENDURO, CLUB, day(0)]);
  for (const [id, n] of [[T1, 1], [T2, 2]]) await pg.query("INSERT INTO motos (id, event_id, name, type, race_class, moto_number, lap_count, status, started_at) VALUES ($1, $2, $3, 'enduro_test', 'All Classes', $4, 2, 'in_progress', $5)", [id, ENDURO, `Test ${n}`, n, minutesAgo(300)]);
  for (let n = 1; n <= 9; n++) {
    await pg.query("INSERT INTO riders (id, first_name, last_name) VALUES ($1, $2, 'T') ON CONFLICT DO NOTHING", [RIDER + n, `R${n}`]);
    await pg.query("INSERT INTO registrations (event_id, rider_id, race_class, status, payment_status) VALUES ($1, $2, 'Open', 'confirmed', 'paid')", [ENDURO, RIDER + n]);
    await pg.query("INSERT INTO rfid_assignments (event_id, rider_id, rfid_number) VALUES ($1, $2, $3)", [ENDURO, RIDER + n, tag(n)]);
  }
  const gate = {};
  for (const [name, connection, places] of [["start", "hand_scanner", [[T1, "start"]]], ["finish", "hand_scanner", [[T1, "finish"]]], ["both", "hand_scanner", [[T2, "start"], [T2, "finish"]]], ["fixedStart", null, [[T1, "start"]]]]) {
    gate[name] = randomBytes(12).toString("hex");
    const { rows: [{ id }] } = await pg.query("INSERT INTO readers (club_id, name, type, token, connection) VALUES ($1, $2, 'rfid', $3, $4) RETURNING id", [CLUB, name, gate[name], connection]);
    for (const [moto, role] of places) await pg.query("INSERT INTO event_reader_assignments (event_id, reader_id, role, moto_id) VALUES ($1, $2, $3, $4)", [ENDURO, id, role, moto]);
  }
  const zero = minutesAgo(200).getTime(), t = (m) => new Date(zero + m * 60_000);
  const send = async (where, n, m, expect) => {
    const { status, body } = await post("POST", `/timing/readers/${gate[where]}/crossing`, { rfidNumber: tag(n), crossingTime: t(m).toISOString(), eventId: ENDURO });
    assert.deepEqual([status, body.ok], [200, !(expect instanceof RegExp && expect.source.startsWith("^No:"))], JSON.stringify(body));
    if (expect) assert.match(`${body.ok ? "" : "No:"}${body.message}`, expect);
  };
  const runs = async (n, test = T1) => (await pg.query("SELECT lap_times, position FROM race_results WHERE moto_id = $1 AND rider_id = $2", [test, RIDER + n])).rows.flatMap((r) => (typeof r.lap_times === "string" ? JSON.parse(r.lap_times) : r.lap_times).map((ms) => ms / 60_000));
  const waits = async (n) => (await pg.query("SELECT count(*)::int AS n FROM refused_reads WHERE event_id = $1 AND status = 'new' AND tag = $2", [ENDURO, tag(n)])).rows[0].n;

  await send("start", 1, 0, /started on Test 1/); await send("finish", 1, 7, /finished on Test 1/);
  assert.deepEqual(await runs(1), [7]);
  console.log("ok - enduro: a start and a finish in order make a run");

  await send("finish", 2, 9, /Waiting for this rider's start/); await send("finish", 2, 9, /Waiting/);
  assert.deepEqual([await runs(2), await waits(2)], [[], 1]);
  await send("start", 2, 1, /started on Test 1/);
  assert.deepEqual([await runs(2), await waits(2)], [[8], 0]);
  await send("start", 2, 1, /Duplicate/); await send("finish", 2, 9, /Duplicate/);
  assert.deepEqual(await runs(2), [8]);
  console.log("ok - enduro: a finish that arrives before its start waits for it, and sending again changes nothing");

  await send("finish", 3, 10); await send("finish", 3, 35); await send("start", 3, 2); await send("start", 3, 30);
  assert.deepEqual([await runs(3), await waits(3)], [[8, 5], 0]);
  console.log("ok - enduro: both runs of a test pair up when the start handheld was offline for all of them");

  await send("start", 4, 0); await send("start", 4, 40, /Waiting for this rider's finish/); await send("finish", 4, 6); await send("finish", 4, 49);
  assert.deepEqual([await runs(4), await waits(4)], [[6, 9], 0]);
  console.log("ok - enduro: the next run's start waits for a late finish");

  await send("finish", 5, 12); await send("start", 5, 50);
  assert.deepEqual([await runs(5), await waits(5)], [[], 1], "the first start was never scanned");
  await send("finish", 5, 58);
  assert.deepEqual([await runs(5), await waits(5)], [[8], 1]);
  console.log("ok - enduro: a finish is never paired with a later start");

  await Promise.all([send("finish", 6, 11), send("start", 6, 3)]);
  assert.deepEqual([await runs(6), await waits(6)], [[8], 0]);
  await send("finish", 7, 14); await send("fixedStart", 7, 4, /started/);
  for (let i = 0; i < 20 && (await waits(7)); i++) await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual([await runs(7), await waits(7)], [[10], 0]);
  console.log("ok - enduro: works when both arrive at once, and with a fixed reader at the start");

  // The rider's tag was given to them while they kept riding: the scan after it arrives first.
  await pg.query("UPDATE motos SET lap_count = 4 WHERE id = $1", [T2]);
  await send("both", 6, 90, /started on Test 2/);
  await send("both", 6, 20, /finish scan on Test 2/); await send("both", 6, 29, /Waiting/);
  assert.deepEqual([await runs(6, T2), await waits(6)], [[], 2], "not while they're out on the test");
  await send("both", 6, 97, /finished on Test 2/);
  assert.deepEqual([await runs(6, T2), await waits(6)], [[7, 9], 0]);
  await send("both", 6, 40); await send("both", 6, 51);
  assert.deepEqual((await pg.query("SELECT crossing_time FROM lap_crossings WHERE moto_id = $1 AND rider_id = $2 ORDER BY id", [T2, RIDER + 6])).rows.map((r) => (new Date(r.crossing_time) - zero) / 60_000), [90, 97, 20, 29, 40, 51], "each at its own time");
  assert.deepEqual([await runs(6, T2), await waits(6)], [[7, 9, 11], 0]);
  await send("both", 6, 93, /start or finish scan on Test 2/); await send("both", 6, 95, /Waiting/);
  assert.deepEqual([await runs(6, T2), await waits(6)], [[7, 9, 11], 2], "nothing inside a run they have");
  await send("finish", 6, 40, /Waiting/); await send("start", 6, 30);
  assert.deepEqual(await runs(6), [8, 10]);
  await pg.query("UPDATE motos SET lap_count = 2 WHERE id = $1", [T2]);
  console.log("ok - enduro: runs from before a rider's tag was known count, even when they've been scanned since");

  await pg.query("INSERT INTO practice_sessions (club_id, name, status, started_at) VALUES ($1, 'Practice', 'active', now())", [CLUB]);
  await send("both", 8, 5, /started on Test 2/); await send("both", 8, 5, /Duplicate/); await send("both", 8, 13, /finished on Test 2/);
  assert.deepEqual(await runs(8, T2), [8]);
  assert.equal((await pg.query("SELECT count(*)::int AS n FROM practice_crossings WHERE session_id IN (SELECT id FROM practice_sessions WHERE club_id = $1)", [CLUB])).rows[0].n, 0);
  await pg.query("DELETE FROM practice_sessions WHERE club_id = $1", [CLUB]);
  console.log("ok - enduro: one handheld at both ends, with a practice running when it sends");

  await pg.query("UPDATE motos SET status = 'completed', completed_at = $2 WHERE id = $1", [T1, t(100)]);
  await send("finish", 9, 99); await send("start", 9, 95);
  assert.deepEqual([await runs(9), await waits(9)], [[4], 0]);
  assert.equal((await pg.query("SELECT position FROM race_results WHERE moto_id = $1 AND rider_id = $2", [T1, RIDER + 9])).rows[0].position > 0, true);
  await send("start", 9, 105, /^No:.*finished/);
  console.log("ok - enduro: runs ridden before a test was finished count when they arrive after; later ones don't");

  // One handheld for both tests. The rider never got a finish on Test 1, which has closed: Test 2 still takes them.
  const { rows: [{ id: bothId }] } = await pg.query("SELECT id FROM readers WHERE token = $1", [gate.both]);
  for (const role of ["start", "finish"]) await pg.query("INSERT INTO event_reader_assignments (event_id, reader_id, role, moto_id) VALUES ($1, $2, $3, $4)", [ENDURO, bothId, role, T1]);
  await pg.query("INSERT INTO lap_crossings (event_id, moto_id, rider_id, rfid_number, crossing_time, lap_number, lap_time_ms) VALUES ($1, $2, $3, $4, $5, 2, 0)", [ENDURO, T1, RIDER + 1, tag(1), t(60)]);
  await send("both", 1, 110, /started on Test 2/); await send("both", 1, 116, /finished on Test 2/);
  assert.deepEqual([await runs(1), await runs(1, T2)], [[7], [6]]);
  await pg.query("DELETE FROM lap_crossings WHERE moto_id = $1 AND rider_id = $2 AND crossing_time = $3", [T1, RIDER + 1, t(60)]);
  console.log("ok - enduro: a missed finish on a closed test doesn't keep the rider off the next one");

  // Each scan says where the handheld was. It has been moved to Test 1 only since; its scans still count at Test 2.
  const CHECK = (await pg.query("INSERT INTO enduro_time_checks (event_id, check_number, name) VALUES ($1, 1, 'Check') RETURNING id", [ENDURO])).rows[0].id;
  const at = async (spots, n, m, expect, where = "start") => {
    const { body } = await post("POST", `/timing/readers/${gate[where]}/crossing`, { rfidNumber: tag(n), crossingTime: t(m).toISOString(), eventId: ENDURO, spots });
    assert.match(`${body.ok ? "" : "No:"}${body.message}`, expect);
  };
  const T2_BOTH = `test:${T2}:start,test:${T2}:finish`;
  await at(T2_BOTH, 9, 121, /started on Test 2/); await at(T2_BOTH, 9, 129, /finished on Test 2/);
  assert.deepEqual([await runs(9), await runs(9, T2)], [[4], [8]]);
  await at(`test:${T2}:finish`, 7, 130, /Waiting for this rider's start scan on Test 2/);
  assert.equal((await pg.query("SELECT spots FROM refused_reads WHERE tag = $1 AND status = 'new' AND event_id = $2", [tag(7), ENDURO])).rows[0].spots, `test:${T2}:finish`);
  await at(`test:${T1}:start`, 7, 90, /started on Test 1/); await at(`test:${T1}:finish`, 7, 98, /finished on Test 1/);
  assert.deepEqual([await runs(7), await runs(7, T2)], [[10, 8], []], "the waiting scan stays with Test 2");
  await at(`test:${EVENT + 1}:start`, 7, 131, /^No:.*isn't in the race any more/);
  await at(`check:${CHECK}`, 7, 60, /arrival recorded/); await at(`check:${CHECK}`, 7, 61, /Already arrived/); await at(`check:${CHECK}`, 7, 59, /arrival recorded/);
  await at(`check:${CHECK}`, 66, 60, /^No:.*not assigned to any rider/);
  const arrived = async () => (await pg.query("SELECT arrival_time AT TIME ZONE 'UTC' AS arrival_time FROM enduro_checkpoint_arrivals WHERE time_check_id = $1", [CHECK])).rows.map((r) => (new Date(r.arrival_time) - zero) / 60_000);
  assert.deepEqual(await arrived(), [59]);
  await pg.query("UPDATE enduro_checkpoint_arrivals SET recorded_by = 'manual', arrival_time = $2::timestamptz AT TIME ZONE 'UTC' WHERE time_check_id = $1", [CHECK, t(65)]);
  await at(`check:${CHECK}`, 7, 58, /Already arrived/);
  assert.deepEqual(await arrived(), [65], "a typed time stays");
  await pg.query("DELETE FROM enduro_checkpoint_arrivals WHERE time_check_id = $1", [CHECK]); await pg.query("DELETE FROM enduro_time_checks WHERE id = $1", [CHECK]);
  await pg.query("DELETE FROM lap_crossings WHERE rider_id = $1 AND moto_id = $2", [RIDER + 9, T2]);
  console.log("ok - enduro: a scan counts where it was made, and the first scan at a time check is the arrival");

  // The same handheld at both tests: scans made during Test 1, or long before, are never runs of Test 2.
  const [{ started_at: wasStarted }] = (await pg.query("SELECT started_at FROM motos WHERE id = $1", [T2])).rows;
  await pg.query("UPDATE motos SET started_at = $2 WHERE id = $1", [T2, t(105)]);
  await send("both", 5, 120, /started on Test 2/); await send("both", 5, 127, /finished on Test 2/);
  await send("both", 5, 80, /started on Test 1/); await send("both", 5, 99, /finished on Test 1/);
  assert.deepEqual([await runs(5), await runs(5, T2)], [[8, 19], [7]]);
  await pg.query("UPDATE motos SET started_at = $2 WHERE id = $1", [T1, t(95)]);
  await send("both", 8, 60, /^No:.*before the test started/); await send("both", 8, 64, /^No:.*before the test started/);
  assert.deepEqual(await runs(8, T2), [8]);
  await pg.query("UPDATE motos SET started_at = $2 WHERE id = ANY($1)", [[T1, T2], wasStarted]);
  console.log("ok - enduro: scans from an earlier test, or from before any test, aren't runs of a later one");

  assert.equal((await web("POST", `/motos/${T1}/finalize`)).status, 200);
  await send("start", 1, 60, /^No:.*official/);
  assert.deepEqual(await runs(1), [7]);
  console.log("ok - enduro: official results don't change by themselves");
} catch (err) {
  failed = true;
  console.error("not ok -", err, "\n--- API log ---\n", log);
} finally {
  api?.kill();
  await cleanup().catch((err) => console.error("cleanup failed:", err.message));
  await pg.end();
}
process.exit(failed ? 1 : 0);
