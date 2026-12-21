import test from "node:test";
import assert from "node:assert/strict";
import { checkSignatureDrawing, drawingPath } from "./signatureDrawing";

const good = { width: 300, height: 150, strokes: [[10, 10, 100, 60, 200, 20], [50, 50]] };

test("a real signature is kept, and none at all is fine (older apps, website)", () => {
  const r = checkSignatureDrawing(good);
  assert.ok(r.ok && r.value);
  assert.deepEqual(r.value!.strokes, good.strokes);
  assert.deepEqual(checkSignatureDrawing(undefined), { ok: true, value: null });
});

test("a blank pad, a tap or a dot isn't a signature", () => {
  for (const strokes of [[], [[10, 10]], [[10, 10, 12, 12]]]) assert.equal(checkSignatureDrawing({ ...good, strokes }).ok, false);
});

test("anything but plain numbers inside the pad is refused", () => {
  for (const bad of [
    "<svg/>", 5, { ...good, width: 0 }, { ...good, width: 1e9 }, { ...good, strokes: "M0 0" },
    { ...good, strokes: [["10", "<script>"]] }, { ...good, strokes: [[10, 10, 400, 10]] }, { ...good, strokes: [[10, 10, 50]] },
    { ...good, strokes: [[10, 10, NaN, 50]] }, { ...good, strokes: [Array(20_000).fill(1)] },
  ]) assert.equal(checkSignatureDrawing(bad).ok, false, JSON.stringify(bad)?.slice(0, 60));
});

test("drawn as a path", () => assert.equal(drawingPath([[1, 2, 3, 4], [5, 6]]), "M1 2L3 4M5 6h0.1"));
