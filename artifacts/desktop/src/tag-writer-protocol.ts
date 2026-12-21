/**
 * The USB tag writer (bench programmer for RM TrackR transponders; CH340 serial,
 * 115200 baud). Decoded on 2026-12-21 from the vendor's POWER_TAG_ConfigTool
 * and checked against a real writer with tag 1abc0046.
 *
 * Every frame is `FE len type … SUM`, len counting the whole frame and
 * SUM = (sum of every byte before it) % 250.
 *
 *  - 0x04, len 21: a tag on the writer, about once a second.
 *    [4..7] = the transponder number as the RM TrackR reports it (1abc0046),
 *    [8..9] = a counter, [10] = signal, [11] / 50 = battery volts.
 *  - 0x20 (sent): change a tag's number. `FE 0B 20 Old(3) New(3) 00 SUM`.
 *    Only the last 3 bytes of the number can change; the first stays (1a).
 *  - 0x21: the result. `FE 09 21 New(3) Status 00 SUM`; 0 ok, 1 fail, 2 timeout
 *    (the tag wasn't in the writer's wake-up range within 5 s).
 */

export const TAG_WRITER_BAUD = 115200;
const START = 0xfe;
const TYPE_TAG = 0x04;
const TYPE_WRITE = 0x20;
const TYPE_WRITE_RESULT = 0x21;

export type WriteStatus = "ok" | "fail" | "timeout" | "unknown";

export type WriterFrame =
  | { kind: "tag"; number: string; voltage: number; signal: number; counter: number }
  | { kind: "writeResult"; newId: string; status: WriteStatus; code: number }
  | { kind: "other"; type: number; hex: string };

export function checksum(bytes: ArrayLike<number>, length: number): number {
  let sum = 0;
  for (let i = 0; i < length; i++) sum += bytes[i];
  return sum % 250;
}

const hex = (bytes: ArrayLike<number>, from: number, to: number) =>
  Array.from({ length: to - from }, (_, i) => bytes[from + i].toString(16).padStart(2, "0")).join("");

/** A transponder number: 8 hex digits, lower case (the RM TrackR's own form). */
export function normalizeNumber(raw: string): string | null {
  const value = String(raw ?? "").replace(/[\s:_-]/g, "").toLowerCase();
  return /^[0-9a-f]{8}$/.test(value) ? value : null;
}

/**
 * Splits complete, valid frames off the front of a receive buffer. Bytes before
 * a start byte and frames with a bad checksum are dropped; an unfinished frame
 * stays in `rest` for the next read.
 */
export function takeFrames(buffer: Buffer): { frames: Buffer[]; rest: Buffer; badChecksums: number } {
  const frames: Buffer[] = [];
  let badChecksums = 0;
  let at = 0;
  while (buffer.length - at >= 5) {
    if (buffer[at] !== START) { at++; continue; }
    const length = buffer[at + 1];
    if (length < 5) { at++; continue; }
    if (buffer.length - at < length) break;
    const frame = buffer.subarray(at, at + length);
    if (checksum(frame, length - 1) === frame[length - 1]) {
      frames.push(Buffer.from(frame));
      at += length;
    } else {
      badChecksums++;
      at++;
    }
  }
  return { frames, rest: Buffer.from(buffer.subarray(at)), badChecksums };
}

export function decodeFrame(frame: Buffer): WriterFrame {
  const type = frame[2];
  if (type === TYPE_TAG && frame.length >= 21) {
    const signal = frame[10] < 128 ? frame[10] : frame[10] - 256;
    return {
      kind: "tag",
      number: hex(frame, 4, 8),
      counter: frame[8] * 256 + frame[9],
      signal,
      voltage: Math.round((frame[11] / 50) * 100) / 100,
    };
  }
  if (type === TYPE_WRITE_RESULT && frame.length >= 7) {
    const code = frame[6];
    const status: WriteStatus = code === 0 ? "ok" : code === 1 ? "fail" : code === 2 ? "timeout" : "unknown";
    return { kind: "writeResult", newId: hex(frame, 3, 6), status, code };
  }
  return { kind: "other", type, hex: frame.toString("hex") };
}

/**
 * The command that changes a tag's number. Both numbers are full 8-digit
 * numbers with the same first byte: the writer can only change the last three.
 */
export function buildWriteFrame(oldNumber: string, newNumber: string): Buffer {
  const from = normalizeNumber(oldNumber);
  const to = normalizeNumber(newNumber);
  if (!from) throw new Error(`"${oldNumber}" isn't a transponder number (8 characters, 0-9 and a-f).`);
  if (!to) throw new Error(`"${newNumber}" isn't a transponder number (8 characters, 0-9 and a-f).`);
  if (from.slice(0, 2) !== to.slice(0, 2)) {
    throw new Error(`The writer can only change the last 6 characters. The new number must start with "${from.slice(0, 2)}", like the tag's.`);
  }
  if (from === to) throw new Error("The tag already has that number.");
  const frame = Buffer.alloc(11);
  frame[0] = START;
  frame[1] = 11;
  frame[2] = TYPE_WRITE;
  Buffer.from(from.slice(2), "hex").copy(frame, 3);
  Buffer.from(to.slice(2), "hex").copy(frame, 6);
  frame[9] = 0;
  frame[10] = checksum(frame, 10);
  return frame;
}
