/**
 * One computer is in charge of each race (owner, 2026-12-22). Whoever starts a race
 * runs it: only they change its clock, laps and results until it's official.
 * Before this, the website and every desktop scored each race on their own and
 * whoever synced last won.
 *
 *  runBy     the desktop in charge; null = the website, or nobody yet
 *  runEpoch  goes up by one each time someone takes charge. 0 = a race from
 *            before this existed: changes are taken as they always were.
 *
 * The higher runEpoch wins, so taking over beats the computer that had it even if
 * that one was offline at the time; when two take over from the same point, the
 * first to reach the website keeps it. Laps from a computer that isn't in charge
 * are never scored or thrown away: they're listed as reads not counted.
 */
export interface RaceCharge {
  runBy: string | null;
  runEpoch: number;
  status: string;
}

/** What a desktop says about a race it's sending changes for. */
export interface PushedCharge {
  runBy: string | null;
  runEpoch: number;
}

export type PushDecision = "accept" | "take_over" | "refuse";

/** May this desktop's changes to a race be stored? `pushed` is null for desktops too old to say. */
export function decidePush(stored: RaceCharge, pushed: PushedCharge | null, computerId: string | null): PushDecision {
  if (!pushed || !computerId) return stored.runBy === null ? "accept" : "refuse";
  // A desktop speaks for itself only.
  if (pushed.runBy !== null && pushed.runBy !== computerId) return "refuse";
  if (pushed.runEpoch > stored.runEpoch) return "take_over";
  if (pushed.runEpoch < stored.runEpoch || pushed.runBy !== stored.runBy) return "refuse";
  // Same knowledge on both sides. A race the website is running isn't the desktop's to change.
  return stored.runBy === computerId || stored.runEpoch === 0 || stored.status === "scheduled" ? "accept" : "refuse";
}

/** On a desktop: is this race someone else's to change? */
export function runElsewhere(race: RaceCharge, computerId: string): boolean {
  if (race.runEpoch === 0 || race.runBy === computerId) return false;
  return race.runBy !== null || race.status !== "scheduled";
}

export const RACE_RUN_ELSEWHERE = "race_run_elsewhere";

export function runElsewhereMessage(who: string): string {
  return `This race is being run on ${who}. Make the change there, or choose Take over on the race's card.`;
}

export function practiceElsewhereMessage(name: string, who: string): string {
  return `Practice "${name}" is being run on ${who}. Make the change there, or choose Take over on the Practice page.`;
}

/**
 * Requests that start, change or remove a practice. Laps aren't here: a practice
 * takes them from every computer (practiceLaps.ts).
 */
export function practiceTarget(method: string, path: string, body: unknown): { sessionId: number | null; starts: boolean } | null {
  if (method === "POST" && /^\/practice\/?$/.test(path)) return { sessionId: null, starts: true };
  const m = /^\/practice\/(\d+)\/?$/.exec(path);
  if (!m || (method !== "PATCH" && method !== "DELETE")) return null;
  return { sessionId: Number(m[1]), starts: method === "PATCH" && (body as { status?: unknown } | null)?.status === "active" };
}

/** A practice left running longer ago than this was forgotten, not running. */
export const LIVE_PRACTICE_MS = 12 * 60 * 60_000;

/** The race a request changes, or the event when it changes every race in it. */
export type RaceTarget =
  | { motoId: number }
  | { crossingId: number }
  | { resultId: number }
  | { eventId: number };

/** Requests that change a race's clock, laps or results. Same routes on the website and the desktop. */
export function raceTarget(method: string, path: string, body: unknown): RaceTarget | null {
  if (method === "GET" || method === "HEAD") return null;
  const b = (body ?? {}) as { motoId?: unknown };
  const id = (v: unknown) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : 0);
  let m = /^\/motos\/(\d+)(?:\/([a-z-]+))?(?:\/|$)/.exec(path);
  if (m && m[2] !== "take-over" && !(m[2] === "refused-reads" && path.endsWith("/dismiss"))) return { motoId: Number(m[1]) };
  m = /^\/events\/\d+\/motos\/(\d+)\/generate-lineup\/?$/.exec(path);
  if (m) return { motoId: Number(m[1]) };
  if (/^\/timing\/manual-crossing\/?$/.test(path) || /^\/events\/\d+\/results\/?$/.test(path)) return id(b.motoId) ? { motoId: id(b.motoId) } : null;
  m = /^\/timing\/crossings\/(\d+)\/?$/.exec(path);
  if (m) return { crossingId: Number(m[1]) };
  m = /^\/events\/\d+\/results\/(\d+)\/laps\/?$/.exec(path);
  if (m) return { resultId: Number(m[1]) };
  m = /^\/events\/(\d+)\/(motos|generate-lineups|results\/publish)\/?$/.exec(path);
  // Adding one race to the day doesn't touch the others.
  if (m && !(m[2] === "motos" && method === "POST")) return { eventId: Number(m[1]) };
  return null;
}
