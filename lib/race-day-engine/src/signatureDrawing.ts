/**
 * A signature drawn with a finger in the rider app, kept as numbers (never an
 * image or markup): the pad's size, and each stroke as x,y,x,y… within it.
 */
export type SignatureDrawing = { width: number; height: number; strokes: number[][] };

const MAX_SIDE = 2000;
const MAX_STROKES = 200;
const MAX_NUMBERS = 12_000;
/** Less finger travel than this (as a share of the pad's width) is a tap or a dot, not a signature. */
const MIN_TRAVEL = 0.15;

const inRange = (n: unknown, max: number): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= max;

/** Total length of the strokes, in pad units. */
export function drawingLength(strokes: number[][]): number {
  let total = 0;
  for (const s of strokes) for (let i = 2; i + 1 < s.length; i += 2) total += Math.hypot(s[i] - s[i - 2], s[i + 1] - s[i - 1]);
  return total;
}

/**
 * Checks a drawing sent by an app. Missing (older apps, the website) is fine: the
 * typed name is the signature. One that was sent must be a real signature.
 */
export function checkSignatureDrawing(value: unknown): { ok: true; value: SignatureDrawing | null } | { ok: false; error: string } {
  if (value === undefined || value === null) return { ok: true, value: null };
  const bad = { ok: false as const, error: "Your signature didn't save. Clear it and sign again." };
  const d = value as Partial<SignatureDrawing>;
  if (typeof value !== "object" || !inRange(d.width, MAX_SIDE) || !inRange(d.height, MAX_SIDE) || d.width < 1 || d.height < 1) return bad;
  if (!Array.isArray(d.strokes) || d.strokes.length > MAX_STROKES) return bad;
  let numbers = 0;
  for (const s of d.strokes) {
    if (!Array.isArray(s) || s.length < 2 || s.length % 2 !== 0) return bad;
    numbers += s.length;
    if (numbers > MAX_NUMBERS) return bad;
    for (let i = 0; i < s.length; i++) if (!inRange(s[i], i % 2 ? d.height : d.width)) return bad;
  }
  if (drawingLength(d.strokes) < d.width * MIN_TRAVEL) return { ok: false, error: "Sign your name with your finger in the box." };
  const round = (n: number) => Math.round(n * 10) / 10;
  return { ok: true, value: { width: round(d.width), height: round(d.height), strokes: d.strokes.map(s => s.map(round)) } };
}

/** The drawing as an SVG path. */
export function drawingPath(strokes: number[][]): string {
  return strokes.map(s => {
    let p = `M${s[0]} ${s[1]}`;
    // A single point still shows as a dot (round line ends).
    if (s.length === 2) return `${p}h0.1`;
    for (let i = 2; i + 1 < s.length; i += 2) p += `L${s[i]} ${s[i + 1]}`;
    return p;
  }).join("");
}
