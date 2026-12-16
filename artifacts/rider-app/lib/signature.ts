// A finger signature as plain numbers: each stroke is x,y,x,y… inside the pad.
// The server checks the same rules (lib/race-day-engine/src/signatureDrawing.ts).

export interface SignatureDrawing { width: number; height: number; strokes: number[][] }

/** The stroke with one more point, kept inside the pad. Points closer than 1.5 add nothing. */
export function addPoint(stroke: number[], x: number, y: number, pad: { width: number; height: number }): number[] {
  const px = Math.min(Math.round(Math.max(x, 0) * 10) / 10, pad.width);
  const py = Math.min(Math.round(Math.max(y, 0) * 10) / 10, pad.height);
  if (stroke.length && Math.hypot(px - stroke[stroke.length - 2], py - stroke[stroke.length - 1]) < 1.5) return stroke;
  return [...stroke, px, py];
}

/** Enough finger travel to be a signature, not a tap. */
export function isSignature(strokes: number[][], width: number): boolean {
  let total = 0;
  for (const s of strokes) for (let i = 2; i + 1 < s.length; i += 2) total += Math.hypot(s[i] - s[i - 2], s[i + 1] - s[i - 1]);
  return width > 0 && total >= width * 0.15;
}

export function strokesPath(strokes: number[][]): string {
  return strokes.map(s => {
    let p = `M${s[0]} ${s[1]}`;
    // A single point still shows as a dot (round line ends).
    if (s.length === 2) return `${p}h0.1`;
    for (let i = 2; i + 1 < s.length; i += 2) p += `L${s[i]} ${s[i + 1]}`;
    return p;
  }).join("");
}
