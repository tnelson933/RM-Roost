import { test } from "node:test";
import assert from "node:assert/strict";
import { formatCoords, parseCoords } from "./coords";

test("reads coordinates as Google Maps copies them", () => {
  assert.deepEqual(parseCoords("39.7392, -104.9903"), { lat: 39.7392, lng: -104.9903 });
  assert.deepEqual(parseCoords("  39.7392,-104.9903 "), { lat: 39.7392, lng: -104.9903 });
  assert.deepEqual(parseCoords("39.7392 -104.9903"), { lat: 39.7392, lng: -104.9903 });
});

test("reads N/S/E/W letters", () => {
  assert.deepEqual(parseCoords("39.7392° N, 104.9903° W"), { lat: 39.7392, lng: -104.9903 });
  assert.deepEqual(parseCoords("33.5 S, 151.2 E"), { lat: -33.5, lng: 151.2 });
  assert.equal(parseCoords("39.7 E, 104.9 W"), null);
});

test("refuses what isn't a place", () => {
  for (const bad of ["", "Denver", "39.7392", "91, 10", "10, 181", "0, 0", "1, 2, 3", "-39 N, 104 W"]) {
    assert.equal(parseCoords(bad), null, bad);
  }
});

test("formats to six places", () => {
  assert.equal(formatCoords({ lat: 39.7392, lng: -104.9903 }), "39.739200, -104.990300");
});
