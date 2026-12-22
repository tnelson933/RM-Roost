import { test } from "node:test";
import assert from "node:assert/strict";
import { groupBikeRequests, type BikeRequest } from "./bikeRequests";

const req = (id: number, year: number, make: string, model: string, riderName: string): BikeRequest =>
  ({ id, year, make, model, riderId: id, riderName, createdAt: `2026-12-${10 + id}T00:00:00.000Z` });

test("the same bike written differently is one row, most-asked first", () => {
  const groups = groupBikeRequests([
    req(1, 1998, "Ossa", "Explorer", "Al A"),
    req(2, 2024, "Gas Gas", "MC 50X", "Bo B"),
    req(3, 2021, "GASGAS", "mc50x", "Cy C"),
  ]);
  assert.deepEqual(groups.map(g => g.ids), [[2, 3], [1]]);
  assert.deepEqual(groups[0].years, [2021, 2024]);
  assert.deepEqual(groups[0].riders, ["Bo B", "Cy C"]);
  assert.equal(groups[0].firstAsked, "2026-12-12T00:00:00.000Z");
  assert.deepEqual(groupBikeRequests([]), []);
});
