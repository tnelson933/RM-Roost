// Run from scripts/: ./node_modules/.bin/tsx --test ../artifacts/rider-app/lib/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { canFilterByStyle, filterByStyle, parseSavedStyles, stylesLabel, toggleStyle } from "./raceStyles";

const events = [
  { id: 1, raceStyle: "motocross" }, { id: 2, raceStyle: "enduro" },
  { id: 3, raceStyle: "cross_country" }, { id: 4, raceStyle: "enduro" },
];
const ids = (list: { id: number }[]) => list.map(e => e.id);

test("race style filter: nothing picked is every race; one or several styles match any of them", () => {
  assert.deepEqual(ids(filterByStyle(events, [])), [1, 2, 3, 4]);
  assert.deepEqual(ids(filterByStyle(events, ["enduro"])), [2, 4]);
  assert.deepEqual(ids(filterByStyle(events, ["motocross", "cross_country"])), [1, 3]);
  assert.deepEqual(filterByStyle([events[0]!], ["enduro"]), []);
});

test("race style filter: a server that doesn't send raceStyle shows every race, whatever was saved", () => {
  const old: { id: number; raceStyle?: string }[] = [{ id: 1 }, { id: 2 }];
  assert.equal(canFilterByStyle(old), false);
  assert.deepEqual(ids(filterByStyle(old, ["enduro"])), [1, 2]);
});

test("race style filter: picking and unpicking", () => {
  assert.deepEqual(toggleStyle([], "enduro"), ["enduro"]);
  assert.deepEqual(toggleStyle(["enduro"], "motocross"), ["motocross", "enduro"]);
  assert.deepEqual(toggleStyle(["motocross", "enduro"], "enduro"), ["motocross"]);
});

test("race style filter: a saved choice survives bad or unknown values", () => {
  assert.deepEqual(parseSavedStyles('["enduro","motocross"]'), ["motocross", "enduro"]);
  assert.deepEqual(parseSavedStyles('["hillclimb","enduro"]'), ["enduro"]);
  for (const bad of [null, "", "{", '"enduro"', "null"]) assert.deepEqual(parseSavedStyles(bad), []);
});

test("race style filter: the empty message names the picked styles", () => {
  assert.equal(stylesLabel(["enduro"]), "Enduro");
  assert.equal(stylesLabel(["motocross", "cross_country"]), "SX/MX or Cross Country");
});
