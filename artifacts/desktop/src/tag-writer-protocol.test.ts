import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWriteFrame, checksum, decodeFrame, normalizeNumber, takeFrames } from "./tag-writer-protocol";

// Captured from the real writer on 2026-12-21 with transponder 1abc0046 on it.
const REAL = Buffer.from("fe1504021abc00460f890091 0000ff5604005b0030".replace(/ /g, ""), "hex");

test("decodes a real tag report: the RM TrackR number, battery and signal", () => {
  const { frames, rest } = takeFrames(REAL);
  assert.equal(frames.length, 1);
  assert.equal(rest.length, 0);
  assert.deepEqual(decodeFrame(frames[0]), { kind: "tag", number: "1abc0046", counter: 3977, signal: 0, voltage: 2.9 });
});

test("splits frames across reads, skips noise and drops bad checksums", () => {
  const bad = Buffer.from(REAL); bad[11] = 0x10; // corrupted voltage, checksum no longer matches
  const stream = Buffer.concat([Buffer.from([0x00, 0x12]), REAL, bad, REAL.subarray(0, 9)]);
  const first = takeFrames(stream);
  assert.equal(first.frames.length, 1);
  assert.equal(first.badChecksums, 1);
  const second = takeFrames(Buffer.concat([first.rest, REAL.subarray(9)]));
  assert.equal(second.frames.length, 1);
  assert.equal((decodeFrame(second.frames[0]) as { number: string }).number, "1abc0046");
});

test("builds the change-number command the vendor tool sends", () => {
  const frame = buildWriteFrame("1abc0046", "1ABC0101");
  assert.equal(frame.toString("hex"), "fe0b20bc0046bc010100" + checksum(frame, 10).toString(16).padStart(2, "0"));
  assert.equal(checksum(frame, 10), (0xfe + 0x0b + 0x20 + 0xbc + 0x00 + 0x46 + 0xbc + 0x01 + 0x01) % 250);
});

test("refuses numbers the writer can't make", () => {
  assert.throws(() => buildWriteFrame("1abc0046", "2abc0046"), /must start with "1a"/);
  assert.throws(() => buildWriteFrame("1abc0046", "1abc46"), /isn't a transponder number/);
  assert.throws(() => buildWriteFrame("1abc0046", "1abc0046"), /already has/);
  assert.equal(normalizeNumber(" 1A BC 00 46 "), "1abc0046");
});

test("decodes write results", () => {
  const ok = Buffer.from([0xfe, 0x09, 0x21, 0xbc, 0x01, 0x01, 0x00, 0x00, 0]);
  ok[8] = checksum(ok, 8);
  assert.deepEqual(decodeFrame(takeFrames(ok).frames[0]), { kind: "writeResult", newId: "bc0101", status: "ok", code: 0 });
  const late = Buffer.from(ok); late[6] = 2; late[8] = checksum(late, 8);
  assert.equal((decodeFrame(takeFrames(late).frames[0]) as { status: string }).status, "timeout");
});
