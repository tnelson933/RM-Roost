import { test } from "node:test";
import assert from "node:assert/strict";
import { overlappingBike, parseBikeInput, type BikeInput } from "./bikeLibrary";

const NOW = new Date(2026, 11, 22);
const ok = { category: "Dirt Bike", make: "Gas Gas", model: " MC 250F ", yearStart: "2021", yearEnd: "" };

test("a new bike takes the make's existing spelling; blank last year means still made", () => {
  const b = parseBikeInput(ok, ["GASGAS", "KTM"], NOW) as BikeInput;
  assert.equal(b.make, "GASGAS");
  assert.equal(b.model, "MC 250F");
  assert.equal(b.yearStart, 2021);
  assert.equal(b.yearEnd, null);
  assert.equal(b.cc, null);
  assert.equal((parseBikeInput({ ...ok, make: "Ossa" }, ["KTM"], NOW) as BikeInput).make, "Ossa");
});

test("bad bikes are refused with what to fix", () => {
  const err = (patch: object) => (parseBikeInput({ ...ok, ...patch }, [], NOW) as { error: string }).error;
  assert.match(err({ category: "Boat" }), /Dirt Bike or Quad/);
  assert.match(err({ make: " - " }), /make/);
  assert.match(err({ model: "" }), /model/);
  assert.match(err({ yearStart: "" }), /first year/);
  assert.match(err({ yearStart: "2050" }), /first year/);
  assert.match(err({ yearEnd: "2019" }), /before/);
  assert.match(err({ yearEnd: "abc" }), /last year/);
});

test("the same bike can be listed twice only for separate years", () => {
  const listed = [{ id: 1, makeKey: "gasgas", modelKey: "mc250f", yearStart: 2010, yearEnd: 2015 }];
  const at = (yearStart: number, yearEnd: number | null) => ({ ...(parseBikeInput(ok, ["GASGAS"], NOW) as BikeInput), yearStart, yearEnd });
  assert.equal(overlappingBike(listed, at(2016, null)), null);
  assert.equal(overlappingBike(listed, at(2015, null))?.id, 1);
  assert.equal(overlappingBike(listed, at(2000, 2009)), null);
  assert.equal(overlappingBike(listed, at(2000, null))?.id, 1);
  assert.equal(overlappingBike(listed, at(2012, 2013), 1), null);
});
