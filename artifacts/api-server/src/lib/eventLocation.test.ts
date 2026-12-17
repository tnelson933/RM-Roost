import { test } from "node:test";
import assert from "node:assert/strict";
import { EVENT_LOCATION_REQUIRED, eventLocationProblem, readCoordsInput } from "./eventLocation";

test("reads coordinates from a request body", () => {
  assert.deepEqual(readCoordsInput({}), { kind: "absent" });
  assert.deepEqual(readCoordsInput({ trackLat: null, trackLng: null }), { kind: "clear" });
  assert.deepEqual(readCoordsInput({ trackLat: "", trackLng: " " }), { kind: "clear" });
  assert.deepEqual(readCoordsInput({ trackLat: 39.7392361, trackLng: "-104.9902514" }), { kind: "set", lat: 39.739236, lng: -104.990251 });
  for (const bad of [{ trackLat: 91, trackLng: 0 }, { trackLat: 10, trackLng: -181 }, { trackLat: 39 }, { trackLat: "abc", trackLng: 1 }, { trackLat: 0, trackLng: 0 }]) {
    assert.deepEqual(readCoordsInput(bad), { kind: "invalid" }, JSON.stringify(bad));
  }
});

test("an event needs a street address or the organizer's coordinates", () => {
  assert.equal(eventLocationProblem({ streetAddress: "1 Main St" }), null);
  assert.equal(eventLocationProblem({ trackLat: 39.7, trackLng: -105, trackCoordsManual: true }), null);
  assert.equal(eventLocationProblem({ streetAddress: "  " }), EVENT_LOCATION_REQUIRED);
  // Coordinates looked up from an old address don't count: they may be stale.
  assert.equal(eventLocationProblem({ trackLat: 39.7, trackLng: -105, trackCoordsManual: false }), EVENT_LOCATION_REQUIRED);
});
