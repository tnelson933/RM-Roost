import test from "node:test";
import assert from "node:assert/strict";
import { addPoint, isSignature, strokesPath } from "./signature";
import { checkSignatureDrawing } from "../../../lib/race-day-engine/src/signatureDrawing";

const pad = { width: 343.2857, height: 190 };

test("what the pad records is accepted by the server, even when the finger slides off", () => {
  let s: number[] = [];
  for (let x = -20; x < 400; x += 7) s = addPoint(s, x, 90 + Math.sin(x / 20) * 150, pad);
  assert.equal(isSignature([s], pad.width), true);
  assert.equal(checkSignatureDrawing({ ...pad, strokes: [s] }).ok, true);
});

test("a tap is neither a signature here nor on the server", () => {
  const s = addPoint(addPoint([], 50, 50, pad), 50.5, 50.5, pad);
  assert.deepEqual(s, [50, 50]);
  assert.equal(isSignature([s], pad.width), false);
  assert.equal(checkSignatureDrawing({ ...pad, strokes: [s] }).ok, false);
  assert.equal(strokesPath([s]), "M50 50h0.1");
});
