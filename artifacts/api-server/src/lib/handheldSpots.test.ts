import assert from "node:assert/strict";
import test from "node:test";
// @ts-expect-error Node's type-stripping runner requires the explicit extension.
import { nameForSpot, placeOnSpot, spotsFor } from "./handheldSpots.ts";

const row = (id: number, readerId: number, role: string, o: object = {}) => ({ id, readerId, role, motoId: null, timeCheckId: null, sequence: null, label: null, ...o });
const names = new Map([[1, "Finish RFID"], [2, "Gate"], [9, "Handheld"]]);
const tests = [{ id: 20, name: "Test 2", motoNumber: 2 }, { id: 10, name: "Test 1", motoNumber: 1 }];
const checks = [{ id: 5, name: "Section 4", checkNumber: 1 }];

test("motocross offers the finish line, and a split only once there is a finish", () => {
  assert.deepEqual(spotsFor("motocross", [], [], [], names).map(s => s.key), ["finish"]);
  const spots = spotsFor("motocross", [], [], [row(1, 1, "finish")], names, 9);
  assert.deepEqual(spots, [
    { key: "finish", label: "Finish line (counts laps)", takenBy: "Finish RFID" },
    { key: "split", label: "Split 1 (segment time only)", takenBy: null },
  ]);
});

test("enduro lists time checks, then tests in order, and says who is there", () => {
  const spots = spotsFor("enduro", tests, checks, [row(1, 2, "start", { motoId: 10 })], names, 9);
  assert.deepEqual(spots.map(s => s.key), ["check:5", "test:10:start", "test:10:finish", "test:10:both", "test:20:start", "test:20:finish", "test:20:both"]);
  assert.equal(spots.find(s => s.key === "test:10:start")!.takenBy, "Gate");
  assert.equal(spots.find(s => s.key === "test:10:both")!.takenBy, "Gate");
  assert.equal(spots.find(s => s.key === "test:20:start")!.takenBy, null);
});

test("placing a handheld touches only its own spot", () => {
  const existing = [row(1, 2, "start", { motoId: 10 }), row(2, 2, "finish", { motoId: 10 }), row(3, 9, "time_check", { timeCheckId: 5 })];
  assert.deepEqual(placeOnSpot("test:10:finish", "enduro", tests, checks, existing, 9), {
    removeIds: [2], add: [{ role: "finish", motoId: 10, timeCheckId: null, sequence: null, label: null }], courseChanged: false,
  });
  assert.equal(placeOnSpot("test:20:both", "enduro", tests, checks, existing, 9)!.add.length, 2);
});

test("on a motocross course placing again moves the reader", () => {
  const existing = [row(1, 1, "finish"), row(2, 9, "split", { sequence: 1, label: "Split 1" })];
  assert.deepEqual(placeOnSpot("finish", "motocross", [], [], existing, 9)!.removeIds, [1, 2]);
  assert.deepEqual(placeOnSpot("split", "motocross", [], [], existing, 9)!.add[0], { role: "split", motoId: null, timeCheckId: null, sequence: 1, label: "Split 1" });
});

test("a spot from another race, or a made-up one, is refused", () => {
  assert.equal(placeOnSpot("check:99", "enduro", tests, checks, [], 9), null);
  assert.equal(placeOnSpot("test:10:sideways", "enduro", tests, checks, [], 9), null);
  assert.equal(placeOnSpot("finish", "enduro", tests, checks, [], 9), null);
});

test("names itself after its spot", () => {
  assert.equal(nameForSpot("Finish line (counts laps)"), "Finish line");
  assert.equal(nameForSpot("Section 4 (time check)"), "Section 4");
  assert.equal(nameForSpot("Test 1: start and finish in one place"), "Test 1");
});
