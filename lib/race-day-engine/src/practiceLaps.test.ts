import { test } from "node:test";
import assert from "node:assert/strict";
import { findPass, renumberPractice } from "./practiceLaps";
import { enteredAt } from "./newestEntry";

test("a late lap from another computer renumbers the rider's laps and split reads", () => {
  const passes = [
    { id: 1, tag: "AA", time: 0, lapNumber: 1, lapTimeMs: null },
    { id: 2, tag: "AA", time: 120_000, lapNumber: 2, lapTimeMs: 120_000 },
    { id: 3, tag: "aa", time: 60_000, lapNumber: 1, lapTimeMs: null },
    { id: 4, tag: "BB", time: 60_000, lapNumber: 1, lapTimeMs: null },
  ];
  const splits = [{ id: 9, tag: "AA", splitSequence: 1, time: 150_000, lapNumber: 2 }, { id: 10, tag: "AA", splitSequence: 1, time: 150_000, lapNumber: 3 }];
  assert.deepEqual(renumberPractice(passes, splits), {
    laps: [{ id: 3, lapNumber: 2, lapTimeMs: 60_000 }, { id: 2, lapNumber: 3, lapTimeMs: 60_000 }],
    splits: [{ id: 9, lapNumber: 3 }], repeatedSplits: [10],
  });
});

test("one pass seen by two computers is one lap", () => {
  const passes = [{ tag: "AA", time: 100_000 }];
  assert.equal(findPass(passes, "aa", 100_000, 10_000, false)?.exact, true);
  assert.equal(findPass(passes, "AA", 101_000, 10_000, true)?.exact, false);
  assert.equal(findPass(passes, "AA", 101_000, 10_000, false), null);
  assert.equal(findPass(passes, "AA", 101_000, 500, true), null); // the session allows laps this short
  assert.equal(findPass(passes, "AA", 107_000, 10_000, true), null);
});

test("a laptop with the wrong time doesn't win or lose because of it", () => {
  const now = Date.UTC(2026, 11, 22, 12), hour = 3_600_000;
  // An hour slow: entered 10 minutes ago, though it says 70.
  assert.equal(enteredAt(new Date(now - hour - 600_000), new Date(now - hour), now).getTime(), now - 600_000);
  assert.equal(enteredAt(new Date(now + hour), null, now).getTime(), now);
  assert.equal(enteredAt(new Date(now - 1_000), new Date(now - 300), now).getTime(), now - 1_000);
});
