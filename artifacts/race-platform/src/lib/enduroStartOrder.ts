/**
 * Enduro start order (Schedule → Generate Tests): the organizer picks, for each
 * class, whether its riders start in a random order or in the order they signed
 * up (first entry in the class starts first). Classes start one after another in
 * the event's class order; start positions run through the whole lineup, so the
 * 5th rider to sign up for a class is that class's 5th starter.
 */

export type EnduroStartOrder = "random" | "signup";

export interface StartOrderEntry {
  riderId: number;
  riderName?: string | null;
  bibNumber?: string | null;
  rfidNumber?: string | null;
  raceClass?: string | null;
  /** The class entry's registration id: a later sign-up has a higher id (cloud and desktop). */
  registrationId?: number | null;
}

export interface EnduroLineupEntry {
  position: number;
  riderId: number;
  riderName: string;
  bibNumber: string | null;
  rfidNumber: string | null;
}

function shuffled<T>(items: T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const signupKey = (e: StartOrderEntry) => e.registrationId ?? Number.MAX_SAFE_INTEGER;

/**
 * The lineup for generated enduro tests. `classOrder` is the event's classes in
 * order; a class missing from it (or a rider with no class) starts after them.
 * A class with no choice in `orders` starts in random order.
 */
export function enduroStartLineup(
  entries: StartOrderEntry[],
  classOrder: string[],
  orders: Record<string, EnduroStartOrder>,
  rng: () => number = Math.random,
): EnduroLineupEntry[] {
  const groups = new Map<string, StartOrderEntry[]>();
  for (const e of entries) {
    const key = e.raceClass ?? "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(e);
  }
  const classes = [
    ...classOrder.filter(c => groups.has(c)),
    ...[...groups.keys()].filter(c => !classOrder.includes(c)),
  ];
  const ordered = classes.flatMap(c => {
    const riders = groups.get(c)!;
    return orders[c] === "signup"
      ? [...riders].sort((a, b) => signupKey(a) - signupKey(b))
      : shuffled(riders, rng);
  });
  return ordered.map((e, i) => ({
    position: i + 1,
    riderId: e.riderId,
    riderName: e.riderName ?? "",
    bibNumber: e.bibNumber ?? null,
    rfidNumber: e.rfidNumber ?? null,
  }));
}
