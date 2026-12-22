import { test } from "node:test";
import assert from "node:assert/strict";
import { cannotAdd, isRepeatRead, looksMissed, refusalKind, RefusalThrottle, type RaceWindow } from "./refusedReads";

const at = (s: number) => new Date(Date.UTC(2026, 11, 22, 18, 0, s));
const race: RaceWindow = { type: "moto", startedAt: at(0), completedAt: at(600), lineup: [1, 2] };

test("why a read was refused", () => {
  assert.equal(refusalKind("anything", true), "registry");
  assert.equal(refusalKind("No moto in progress for this club", false), "not_running");
  assert.equal(refusalKind("No active practice or moto is accepting active-transponder crossings", false), "not_running");
  assert.equal(refusalKind("This rider's moto has already finished", false), "finished");
  assert.equal(refusalKind("Something else", false), "other");
  assert.ok(isRepeatRead("Duplicate read ignored") && isRepeatRead("Practice crossing ignored by the debounce window"));
});

test("a missed lap is during the race, by a rider in it, with no lap already there", () => {
  const read = { kind: "not_running" as const, at: at(120), riderId: 1 };
  assert.equal(looksMissed(read, race, [], at(900)), true);
  assert.equal(looksMissed(read, race, [at(121)], at(900)), false);
  assert.equal(looksMissed({ ...read, riderId: 9 }, race, [], at(900)), false);
  assert.equal(looksMissed({ ...read, riderId: null }, race, [], at(900)), false);
  assert.equal(looksMissed({ ...read, at: at(601) }, race, [], at(900)), false);
  assert.equal(looksMissed({ ...read, kind: "finished" }, race, [], at(900)), false);
});

test("what can never be added", () => {
  assert.equal(cannotAdd("not_running", at(10), race), null);
  assert.match(cannotAdd("registry", at(10), race)!, /registered/);
  assert.match(cannotAdd("other", new Date(at(0).getTime() - 1), race)!, /before the race started/);
  assert.match(cannotAdd("other", at(10), { ...race, type: "enduro_test" })!, /by hand/);
  assert.match(cannotAdd("other", at(10), { ...race, startedAt: null })!, /hasn't been started/);
});

test("a tag parked by the loop is listed once a minute", () => {
  const t = new RefusalThrottle();
  assert.deepEqual([0, 5, 59, 61].map((s) => t.accept("a", "not_running", at(s))), [true, false, false, true]);
  assert.equal(t.accept("b", "not_running", at(5)), true);
});
