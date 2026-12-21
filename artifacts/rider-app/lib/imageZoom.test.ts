// Run from scripts/: ./node_modules/.bin/tsx --test ../artifacts/rider-app/lib/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_ZOOM, clampOffset, fitInside, sharpness, zoomOffset } from "./imageZoom";

test("flyer: fits a tall and a wide picture inside the screen", () => {
  assert.deepEqual(fitInside({ width: 1000, height: 2000 }, { width: 400, height: 600 }), { width: 300, height: 600 });
  assert.deepEqual(fitInside({ width: 2000, height: 1000 }, { width: 400, height: 600 }), { width: 400, height: 200 });
});

test("flyer: can't be dragged off screen, or at all until it's larger than the screen", () => {
  assert.equal(clampOffset(50, 300, 400, 1), 0);
  assert.equal(clampOffset(500, 300, 400, 2), 100);
  assert.equal(clampOffset(-500, 300, 400, 2), -100);
  assert.equal(clampOffset(40, 300, 400, 2), 40);
});

test("flyer: zooming keeps the point under the fingers where it is", () => {
  const offset = 10, focal = 60, from = 1, to = 3;
  const point = (focal - offset) / from;
  assert.equal(zoomOffset(offset, focal, from, to) + point * to, focal);
});

test("flyer: laid out only as large as the picture's own pixels", () => {
  assert.equal(sharpness({ width: 2400, height: 1 }, { width: 400, height: 1 }, 3), 2);
  assert.equal(sharpness({ width: 300, height: 1 }, { width: 400, height: 1 }, 3), 1);
  assert.equal(sharpness({ width: 90000, height: 1 }, { width: 400, height: 1 }, 3), MAX_ZOOM);
});
