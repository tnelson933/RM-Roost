// Shared by the CI tests that need the real API and two desktops (each its own
// offline server, database and sync engine): race-in-charge.mts and
// practice-and-checks.mts. Refuses non-local databases.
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
  console.error("two-desktops: DATABASE_URL must be a throwaway local database");
  process.exit(2);
}
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise<number>((resolve) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const { port } = s.address() as { port: number }; s.close(() => resolve(port)); }); });

export const CLUB = 983_001, EVENT = 983_100, RIDER = 983_000;
const range = [983_000, 983_999];
export const tag = (n: number) => `e20098300000000000000${String(n).padStart(3, "0")}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rm-in-charge-"));
export const pg = new Client({ connectionString: databaseUrl });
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
  await pg.query("DELETE FROM practice_split_crossings WHERE session_id IN (SELECT id FROM practice_sessions WHERE club_id = $1)", [CLUB]);
  await pg.query("DELETE FROM practice_crossings WHERE session_id IN (SELECT id FROM practice_sessions WHERE club_id = $1)", [CLUB]);
  await pg.query("DELETE FROM practice_sessions WHERE club_id = $1", [CLUB]);
  for (const t of ["event_reader_assignments", "enduro_checkpoint_arrivals", "enduro_time_checks"]) await pg.query(`DELETE FROM ${t} WHERE event_id BETWEEN $1 AND $2`, range);
  for (const t of ["race_gas_credits", "split_crossings", "lap_crossings", "race_results", "checkins", "motos", "registrations", "rfid_assignments", "event_publication"]) await pg.query(`DELETE FROM ${t} WHERE event_id BETWEEN $1 AND $2`, range);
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

export interface Desktop {
  sync(): Promise<void>;
  call: Client;
  db: any;
  read(rider: number, at: number): ReturnType<Client>;
  moto(n: number): any;
  laps(n: number): number[];
  waiting(): number;
}
type Client = Awaited<ReturnType<typeof client>>;

export async function twoDesktops(run: (t: { site: string; web: Client; a: Desktop; b: Desktop }) => Promise<void>): Promise<never> {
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
    const desktop = async (name: string): Promise<Desktop> => {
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
        sync, call, db,
        read: (rider: number, at: number) => call("POST", "/timing/active/crossing", { rfidNumber: tag(rider), crossingTime: new Date(at).toISOString() }),
        moto: (n: number) => db.prepare("SELECT * FROM motos WHERE id = ?").get(EVENT + n) as any,
        laps: (n: number) => (db.prepare("SELECT rider_id FROM lap_crossings WHERE moto_id = ? ORDER BY crossing_time").all(EVENT + n) as any[]).map((r) => r.rider_id - RIDER),
        waiting: () => (db.prepare("SELECT COUNT(*) AS n FROM _write_queue WHERE synced_at IS NULL").get() as any).n as number,
      };
    };
    await run({ site, web: await client(site), a: await desktop("laptop-a"), b: await desktop("laptop-b") });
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
}
