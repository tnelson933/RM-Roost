/**
 * Reads that reached the server but weren't counted. Both servers keep them with
 * the reason and show them on the race they belong to, so an organizer can add a
 * missed lap at the moment it was read (owner, 2026-12-22).
 */
import { isBurstDuplicate } from "./crossings";

export type RefusalKind =
  /** Unregistered RM TrackR hardware: never timed, so it can't be added. */
  | "registry"
  /** No race or practice was running (or RM Connect hadn't been told). */
  | "not_running"
  /** This rider's race was already over. */
  | "finished"
  | "other";

/** A resent or double read: the lap is already there, nothing to keep. */
export function isRepeatRead(message: string): boolean {
  return /debounce|duplicate/i.test(message);
}

export function refusalKind(message: string, registry: boolean): RefusalKind {
  if (registry) return "registry";
  if (/already finished|already completed/i.test(message)) return "finished";
  if (/no (active )?(moto|practice|race)|isn't running|hasn't been started|in progress/i.test(message)) return "not_running";
  return "other";
}

/** Reads around a race worth showing on its card. */
export const REFUSED_WINDOW_MS = 10 * 60_000;

export interface RaceWindow {
  type: string;
  startedAt: Date | null;
  completedAt: Date | null;
  /** Rider ids in the gate; empty = anyone. */
  lineup: number[];
}

/** Can this read become a lap of the race? Null, or why not. */
export function cannotAdd(kind: RefusalKind, at: Date, race: RaceWindow): string | null {
  if (kind === "registry") return "This transponder or reader isn't registered with RM Roost, so it can't be timed.";
  if (race.type === "enduro_test") return "On an enduro test, enter the rider's number by hand instead.";
  if (race.type === "practice") return "Reads can only be added to a race.";
  if (!race.startedAt) return "This race hasn't been started.";
  if (at.getTime() < race.startedAt.getTime()) return "This was read before the race started.";
  return null;
}

/**
 * Probably a missed lap: read while the race was on, by a rider in it, with no
 * lap already at that moment. These are counted on the race's card; the rest are
 * listed underneath.
 */
export function looksMissed(
  read: { kind: RefusalKind; at: Date; riderId: number | null },
  race: RaceWindow,
  lapTimes: Date[],
  now: Date,
): boolean {
  if (read.kind === "finished" || cannotAdd(read.kind, read.at, race)) return false;
  if (read.at.getTime() > (race.completedAt ?? now).getTime()) return false;
  if (race.lineup.length > 0 && (read.riderId == null || !race.lineup.includes(read.riderId))) return false;
  return !isBurstDuplicate(read.at, lapTimes);
}

/** Skips repeats of a tag parked by the loop, so the list stays readable. */
export class RefusalThrottle {
  private readonly last = new Map<string, number>();

  accept(key: string, kind: RefusalKind, at: Date): boolean {
    const gap = kind === "not_running" || kind === "registry" ? 60_000 : 10_000;
    const previous = this.last.get(key);
    if (previous !== undefined && Math.abs(at.getTime() - previous) < gap) return false;
    this.last.delete(key);
    this.last.set(key, at.getTime());
    if (this.last.size > 5_000) this.last.delete(this.last.keys().next().value!);
    return true;
  }
}
