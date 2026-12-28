/**
 * Handheld scanners keep scans while they have no service and send them later
 * with their original times. By then the race may be finished, or the next one
 * running. A late scan belongs to the race that was running when it was scanned
 * (owner, 2026-12-28).
 */
export type RaceSpan = {
  id: number;
  type: string;
  status: string;
  startedAt: Date | null;
  completedAt: Date | null;
  /** Rider ids in the gate; empty = anyone. */
  lineup: number[];
};

/**
 * The finished race a scan belongs to, or null when it should be handled as a
 * live scan. `riderId` is null for a tag no rider has.
 */
export function finishedRaceFor(at: Date, riderId: number | null, races: RaceSpan[]): number | null {
  const t = at.getTime();
  const running = (r: RaceSpan) => !!r.startedAt && r.startedAt.getTime() <= t
    && (r.status === "in_progress" || (r.status === "completed" && !!r.completedAt && t <= r.completedAt.getTime()));
  const then = races.filter((r) => r.type !== "practice" && r.type !== "enduro_test" && running(r));
  const finished = then.filter((r) => r.status === "completed")
    .sort((a, b) => b.startedAt!.getTime() - a.startedAt!.getTime());
  if (finished.length === 0) return null;

  // Staggered starts overlap: the rider's own race wins, whether finished or still running.
  const theirs = riderId == null ? [] : then.filter((r) => r.lineup.includes(riderId));
  if (theirs.some((r) => r.status === "in_progress")) return null;
  const own = finished.find((r) => theirs.includes(r));
  if (own) return own.id;
  // In nobody's lineup: a race still running keeps the scan, as it would live.
  return then.some((r) => r.status === "in_progress") ? null : finished[0].id;
}
