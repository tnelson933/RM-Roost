/**
 * Where a handheld scanner can work in a race, in the organizer's words.
 *
 * Reader Setup asks "which race?" and "where on the course?" and saves the answer
 * as an ordinary reader assignment, the same rows the Course Map edits. Adding a
 * handheld only ever touches its own spot: every other reader on the race stays.
 */
export type SpotAssignment = {
  id?: number;
  readerId: number;
  role: string;
  motoId: number | null;
  timeCheckId: number | null;
  sequence: number | null;
  label: string | null;
};
export type Spot = { key: string; label: string; takenBy: string | null };
type Test = { id: number; name: string; motoNumber: number | null };
type Check = { id: number; name: string; checkNumber: number };

export type NewRow = Pick<SpotAssignment, "role" | "motoId" | "timeCheckId" | "sequence" | "label">;

/** Does this row sit on that spot? */
function onSpot(key: string, a: SpotAssignment): boolean {
  if (key === "finish") return a.role === "finish" && a.motoId == null;
  const [kind, id, end] = key.split(":");
  if (kind === "check") return a.role === "time_check" && a.timeCheckId === Number(id);
  if (kind === "test") {
    return a.motoId === Number(id) && (end === "both" ? a.role === "start" || a.role === "finish" : a.role === end);
  }
  return false; // a new split never replaces anything
}

export function spotsFor(
  raceStyle: string,
  tests: Test[],
  checks: Check[],
  assignments: SpotAssignment[],
  readerNames: Map<number, string>,
  forReaderId: number | null = null,
): Spot[] {
  const spot = (key: string, label: string): Spot => {
    const others = assignments.filter(a => onSpot(key, a) && a.readerId !== forReaderId).map(a => readerNames.get(a.readerId) ?? "another reader");
    return { key, label, takenBy: others.length ? [...new Set(others)].join(" and ") : null };
  };
  if (raceStyle !== "enduro") {
    const splits = assignments.filter(a => a.role === "split" && a.readerId !== forReaderId).length;
    const spots = [spot("finish", "Finish line (counts laps)")];
    // A split only means something against a finish line.
    if (assignments.some(a => onSpot("finish", a) && a.readerId !== forReaderId)) spots.push(spot("split", `Split ${splits + 1} (segment time only)`));
    return spots;
  }
  return [
    ...[...checks].sort((a, b) => a.checkNumber - b.checkNumber).map(c => spot(`check:${c.id}`, `${c.name} (time check)`)),
    ...[...tests].sort((a, b) => (a.motoNumber ?? 0) - (b.motoNumber ?? 0)).flatMap(t => [
      spot(`test:${t.id}:start`, `${t.name}: start`),
      spot(`test:${t.id}:finish`, `${t.name}: finish`),
      spot(`test:${t.id}:both`, `${t.name}: start and finish in one place`),
    ]),
  ];
}

/** The rows to remove and add to put this reader on that spot. Null when the spot isn't in this race. */
export function placeOnSpot(
  key: string,
  raceStyle: string,
  tests: Test[],
  checks: Check[],
  assignments: SpotAssignment[],
  readerId: number,
): { removeIds: number[]; add: NewRow[]; courseChanged: boolean } | null {
  if (!spotsFor(raceStyle, tests, checks, assignments, new Map(), readerId).some(s => s.key === key)) return null;
  const enduro = raceStyle === "enduro";
  // On a motocross course a reader is in one place, so placing it again moves it.
  // On an enduro one handheld can cover several spots.
  const remove = assignments.filter(a => onSpot(key, a) || (!enduro && a.readerId === readerId));
  const row = (r: Partial<NewRow>): NewRow => ({ role: "finish", motoId: null, timeCheckId: null, sequence: null, label: null, ...r });
  const [kind, id, end] = key.split(":");
  const add: NewRow[] =
    kind === "check" ? [row({ role: "time_check", timeCheckId: Number(id) })]
      : kind === "test" ? (end === "both" ? ["start", "finish"] : [end]).map(role => row({ role, motoId: Number(id) }))
        : kind === "split" ? (() => {
          const n = assignments.filter(a => a.role === "split" && a.readerId !== readerId).length + 1;
          return [row({ role: "split", sequence: n, label: `Split ${n}` })];
        })()
          : [row({ role: "finish" })];
  return { removeIds: remove.map(a => a.id!).filter(n => n != null), add, courseChanged: !enduro };
}

/** A sensible name when the organizer doesn't type one: "Finish line", "Section 4". */
export function nameForSpot(label: string | undefined): string {
  return (label ?? "").replace(/ \((time check|counts laps|segment time only)\)$/, "").replace(/: start and finish in one place$/, "").slice(0, 60);
}
