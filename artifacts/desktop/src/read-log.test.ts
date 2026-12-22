import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ReadLog } from "./read-log";

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "rm-read-log-"));
const files = (dir: string) => fs.readdirSync(dir).filter((f) => f.endsWith(".jsonl"));

test("a killed app still has every read it hadn't been answered for", () => {
  const dir = temp();
  const child = path.join(dir, "child.ts");
  fs.writeFileSync(child, `
    import { ReadLog } from ${JSON.stringify(path.join(__dirname, "read-log.ts").replaceAll("\\", "/"))};
    const log = new ReadLog(${JSON.stringify(path.join(dir, "log"))});
    const ids = ["a", "b", "c"].map((tag) => log.add({ tag }));
    log.done(ids[1], "received");
    process.kill(process.pid, "SIGKILL");
  `);
  const run = spawnSync(process.execPath, [...process.execArgv.filter((a) => !a.startsWith("--test")), child]);
  assert.notEqual(run.status, 0);
  const log = new ReadLog<{ tag: string }>(path.join(dir, "log"));
  assert.deepEqual(log.unanswered(60_000).map((r) => r.read.tag), ["a", "c"]);
  log.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("a line cut off by a power cut loses only itself", () => {
  const dir = temp();
  const log = new ReadLog<{ tag: string }>(dir);
  log.add({ tag: "a" });
  log.close();
  fs.appendFileSync(path.join(dir, files(dir)[0]), '{"id":"x","at":1,"re');
  const next = new ReadLog<{ tag: string }>(dir);
  next.add({ tag: "b" });
  assert.deepEqual(next.unanswered(60_000).map((r) => r.read.tag), ["a", "b"]);
  next.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test("keeps 14 days, ignores old reads, and remembers the last contact", () => {
  const dir = temp();
  let now = Date.UTC(2026, 11, 1, 18);
  const log = new ReadLog<{ tag: string }>(dir, { now: () => now });
  for (let d = 0; d < 20; d++, now += 86_400_000) log.add({ tag: `d${d}` });
  assert.equal(files(dir).length, 14);
  assert.deepEqual(log.unanswered(6 * 3_600_000), []);
  log.heardFrom("r1", now);
  log.close();
  assert.equal(new ReadLog(dir, { now: () => now }).lastHeardFrom("r1"), now);
  assert.equal(new ReadLog(dir, { now: () => now }).lastHeardFrom("r2"), null);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("a folder that can't be written doesn't stop timing", () => {
  const dir = temp();
  const file = path.join(dir, "not-a-folder");
  fs.writeFileSync(file, "");
  const warnings: string[] = [];
  const log = new ReadLog<{ tag: string }>(file, { warn: (m) => warnings.push(m) });
  log.done(log.add({ tag: "a" }), "received");
  log.heardFrom("r1", Date.now());
  assert.equal(warnings.length, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});
