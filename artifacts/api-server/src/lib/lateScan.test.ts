import test from "node:test";
import assert from "node:assert/strict";
import { finishedRaceFor, type RaceSpan } from "./lateScan";

const at = (hhmm: string) => new Date(`2026-12-28T${hhmm}:00Z`);
const race = (id: number, status: string, start: string | null, end: string | null, lineup: number[] = [], type = "moto"): RaceSpan =>
  ({ id, type, status, startedAt: start ? at(start) : null, completedAt: end ? at(end) : null, lineup });

const moto1 = race(1, "completed", "10:00", "10:20", [5, 6]);

test("a scan made during a finished race goes to that race", () => {
  assert.equal(finishedRaceFor(at("10:10"), 5, [moto1]), 1);
  assert.equal(finishedRaceFor(at("10:20"), 5, [moto1]), 1);
});

test("the next race running when it arrives doesn't get it", () => {
  assert.equal(finishedRaceFor(at("10:10"), 5, [moto1, race(2, "in_progress", "10:25", null, [5, 6])]), 1);
});

test("a live scan stays with the race running now", () => {
  assert.equal(finishedRaceFor(at("10:30"), 5, [moto1, race(2, "in_progress", "10:25", null, [5, 6])]), null);
});

test("scans before the start, after the finish or between races aren't laps", () => {
  assert.equal(finishedRaceFor(at("09:59"), 5, [moto1]), null);
  assert.equal(finishedRaceFor(at("10:22"), 5, [moto1, race(2, "in_progress", "10:25", null, [5, 6])]), null);
});

test("in a staggered start the scan goes to the rider's own race", () => {
  const partner = race(2, "in_progress", "10:01", null, [7]);
  assert.equal(finishedRaceFor(at("10:10"), 5, [moto1, partner]), 1);
  assert.equal(finishedRaceFor(at("10:10"), 7, [moto1, partner]), null);
  assert.equal(finishedRaceFor(at("10:10"), null, [moto1, partner]), null);
  assert.equal(finishedRaceFor(at("10:10"), 8, [moto1, partner]), null);
  assert.equal(finishedRaceFor(at("10:10"), 7, [moto1, race(2, "completed", "10:01", "10:15", [7])]), 2);
});

test("unknown tags are kept with the race too, so they can be assigned later", () => {
  assert.equal(finishedRaceFor(at("10:10"), null, [moto1]), 1);
});

test("practice, enduro tests and races that never ran are left alone", () => {
  assert.equal(finishedRaceFor(at("10:10"), 5, [
    race(1, "completed", "10:00", "10:20", [], "practice"), race(2, "completed", "10:00", "10:20", [], "enduro_test"), race(3, "scheduled", null, null),
  ]), null);
});
