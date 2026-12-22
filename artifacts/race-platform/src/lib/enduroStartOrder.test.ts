import { test } from "node:test";
import assert from "node:assert/strict";
import { enduroStartLineup, type StartOrderEntry } from "./enduroStartOrder";

// Check-ins come back sorted by last name, not by sign-up.
const entries: StartOrderEntry[] = [
  { riderId: 1, riderName: "Ann Adams", raceClass: "B", registrationId: 30, bibNumber: "11" },
  { riderId: 2, riderName: "Bo Baker", raceClass: "A", registrationId: 12 },
  { riderId: 3, riderName: "Cy Cole", raceClass: "B", registrationId: 10 },
  { riderId: 4, riderName: "Di Dunn", raceClass: "A", registrationId: 5 },
  { riderId: 5, riderName: "Ed Eck", raceClass: "B", registrationId: 20 },
  { riderId: 6, riderName: "Fay Fox", raceClass: "Open", registrationId: 1 },
];

test("sign-up order: first entry in the class starts first, classes in event order", () => {
  const lineup = enduroStartLineup(entries, ["A", "B"], { A: "signup", B: "signup" });
  assert.deepEqual(lineup.map(l => l.riderId), [4, 2, 3, 5, 1, 6]);
  assert.deepEqual(lineup.map(l => l.position), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(lineup[4], { position: 5, riderId: 1, riderName: "Ann Adams", bibNumber: "11", rfidNumber: null });
});

test("random classes are shuffled within the class and stay in their class block", () => {
  // rng 0 always swaps the last item with the first.
  const lineup = enduroStartLineup(entries, ["A", "B"], { A: "signup", B: "random" }, () => 0);
  assert.deepEqual(lineup.slice(0, 2).map(l => l.riderId), [4, 2]);
  assert.deepEqual(new Set(lineup.slice(2, 5).map(l => l.riderId)), new Set([1, 3, 5]));
  assert.notDeepEqual(lineup.slice(2, 5).map(l => l.riderId), [1, 3, 5]);
  assert.equal(lineup[5].riderId, 6);
});

test("a class with no choice is random; every rider is placed once", () => {
  const lineup = enduroStartLineup(entries, ["A", "B"], {});
  assert.equal(lineup.length, entries.length);
  assert.deepEqual(new Set(lineup.map(l => l.riderId)), new Set([1, 2, 3, 4, 5, 6]));
  assert.deepEqual(new Set(lineup.slice(0, 2).map(l => l.riderId)), new Set([2, 4]));
});
