import { test } from "node:test";
import assert from "node:assert/strict";
import { decidePush, practiceTarget, raceTarget, runElsewhere } from "./raceCharge";

const race = (runBy: string | null, runEpoch: number, status = "in_progress") => ({ runBy, runEpoch, status });

test("who may change a race", () => {
  // Nobody has started it: any desktop can, and its start takes charge.
  assert.equal(decidePush(race(null, 0, "scheduled"), { runBy: "a", runEpoch: 1 }, "a"), "take_over");
  assert.equal(decidePush(race("a", 1), { runBy: "a", runEpoch: 1 }, "a"), "accept");
  assert.equal(decidePush(race("a", 1), { runBy: "b", runEpoch: 1 }, "b"), "refuse");
  // B took over on purpose; A was offline and doesn't know yet.
  assert.equal(decidePush(race("a", 1), { runBy: "b", runEpoch: 2 }, "b"), "take_over");
  assert.equal(decidePush(race("b", 2), { runBy: "a", runEpoch: 1 }, "a"), "refuse");
  // Both took over from the same point: the first to arrive keeps it.
  assert.equal(decidePush(race("b", 2), { runBy: "a", runEpoch: 2 }, "a"), "refuse");
  // The website is running it.
  assert.equal(decidePush(race(null, 1), { runBy: null, runEpoch: 1 }, "a"), "refuse");
  assert.equal(decidePush(race(null, 1), { runBy: "a", runEpoch: 1 }, "a"), "refuse");
  // Restarted: free again, so line-ups can be edited anywhere.
  assert.equal(decidePush(race(null, 2, "scheduled"), { runBy: null, runEpoch: 2 }, "a"), "accept");
  // A desktop can't speak for another one.
  assert.equal(decidePush(race("a", 1), { runBy: "a", runEpoch: 5 }, "b"), "refuse");
});

test("older desktops and older races keep working", () => {
  assert.equal(decidePush(race(null, 0), null, null), "accept");
  assert.equal(decidePush(race("a", 1), null, null), "refuse");
  assert.equal(decidePush(race(null, 0, "completed"), { runBy: null, runEpoch: 0 }, "a"), "accept");
  assert.equal(runElsewhere(race(null, 0), "a"), false);
});

test("on a desktop, a race belongs to someone else", () => {
  assert.equal(runElsewhere(race("a", 1), "a"), false);
  assert.equal(runElsewhere(race("b", 1), "a"), true);
  assert.equal(runElsewhere(race(null, 1), "a"), true);
  assert.equal(runElsewhere(race(null, 2, "scheduled"), "a"), false);
});

test("which requests change a practice", () => {
  assert.deepEqual(practiceTarget("POST", "/practice", {}), { sessionId: null, starts: true });
  assert.deepEqual(practiceTarget("PATCH", "/practice/4", { status: "ended" }), { sessionId: 4, starts: false });
  assert.deepEqual(practiceTarget("PATCH", "/practice/4", { status: "active" }), { sessionId: 4, starts: true });
  assert.deepEqual(practiceTarget("DELETE", "/practice/4", undefined), { sessionId: 4, starts: false });
  for (const [m, p] of [["GET", "/practice/4"], ["POST", "/practice/4/crossing"], ["POST", "/practice/4/take-over"], ["POST", "/practice/active/crossing"]]) assert.equal(practiceTarget(m, p, {}), null);
});

test("which requests change a race", () => {
  const t = (method: string, path: string, body?: unknown) => raceTarget(method, path, body);
  assert.deepEqual(t("PATCH", "/motos/5"), { motoId: 5 });
  assert.deepEqual(t("POST", "/motos/5/riders/9/close-run"), { motoId: 5 });
  assert.deepEqual(t("POST", "/motos/5/refused-reads/2/add"), { motoId: 5 });
  assert.deepEqual(t("POST", "/timing/manual-crossing", { motoId: "7" }), { motoId: 7 });
  assert.deepEqual(t("DELETE", "/timing/crossings/8"), { crossingId: 8 });
  assert.deepEqual(t("PATCH", "/events/1/results/3/laps"), { resultId: 3 });
  assert.deepEqual(t("DELETE", "/events/1/motos"), { eventId: 1 });
  for (const [method, path] of [["GET", "/motos/5"], ["POST", "/motos/5/take-over"], ["POST", "/motos/5/refused-reads/2/dismiss"], ["POST", "/events/1/motos"], ["POST", "/events/1/motos/reorder"], ["POST", "/events/1/checkins"]]) {
    assert.equal(t(method, path), null, `${method} ${path}`);
  }
});
