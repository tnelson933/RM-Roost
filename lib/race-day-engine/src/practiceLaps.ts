/**
 * Practice laps from every computer count: one computer runs the practice (its
 * start, end and countdown), but a read on another one belongs to the session too.
 * So laps are merged, then numbered again in time order.
 */

/** Two reads of a tag closer than this are one pass seen by two computers. */
export const SAME_PASS_MS = 5_000;

export interface PracticePass { id: number; tag: string; time: number; lapNumber: number; lapTimeMs: number | null }
export interface PracticeSplit { id: number; tag: string; splitSequence: number; time: number; lapNumber: number }

export const sameTag = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The pass this read already is: the same moment, or (`merge`) one another computer saw. */
export function findPass<T extends { tag: string; time: number }>(passes: readonly T[], tag: string, time: number, debounceMs: number, merge: boolean): { pass: T; exact: boolean } | null {
  let near: T | null = null;
  const window = merge ? Math.min(debounceMs, SAME_PASS_MS) : 0;
  for (const pass of passes) {
    if (!sameTag(pass.tag, tag)) continue;
    if (pass.time === time) return { pass, exact: true };
    if (Math.abs(pass.time - time) < window) near = pass;
  }
  return near ? { pass: near, exact: false } : null;
}

/** What to change so every tag's laps are 1, 2, 3… in time order, with its split reads on the right laps. */
export function renumberPractice(passes: readonly PracticePass[], splits: readonly PracticeSplit[]) {
  const byTag = new Map<string, PracticePass[]>();
  for (const pass of [...passes].sort((a, b) => a.time - b.time || a.id - b.id)) {
    const key = pass.tag.trim().toLowerCase();
    byTag.set(key, [...(byTag.get(key) ?? []), pass]);
  }
  const laps: Array<{ id: number; lapNumber: number; lapTimeMs: number | null }> = [];
  for (const list of byTag.values()) {
    list.forEach((pass, i) => {
      const lapTimeMs = i === 0 ? null : pass.time - list[i - 1].time;
      if (pass.lapNumber !== i + 1 || pass.lapTimeMs !== lapTimeMs) laps.push({ id: pass.id, lapNumber: i + 1, lapTimeMs });
    });
  }
  const moved: Array<{ id: number; lapNumber: number }> = [], repeated: number[] = [];
  const taken = new Set<string>();
  for (const split of [...splits].sort((a, b) => a.time - b.time || a.id - b.id)) {
    const tag = split.tag.trim().toLowerCase();
    const lapNumber = (byTag.get(tag) ?? []).filter((p) => p.time < split.time).length || split.lapNumber;
    const key = `${tag}/${split.splitSequence}/${lapNumber}`;
    if (taken.has(key)) { repeated.push(split.id); continue; }
    taken.add(key);
    if (lapNumber !== split.lapNumber) moved.push({ id: split.id, lapNumber });
  }
  return { laps, splits: moved, repeatedSplits: repeated };
}
