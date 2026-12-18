import { rankClassOverall } from "./classOverall";

/**
 * What the embeddable event and series widgets list for one class: an overall
 * ranking that includes every rider, and each race (heat, main, moto, enduro
 * test) on its own, so anyone can find any race they were in.
 */

export type WidgetMoto = {
  id: number;
  name?: string | null;
  motoNumber?: number | null;
  raceClass?: string | null;
  status?: string | null;
  type?: string | null;
};

export type WidgetResult = {
  riderId: number;
  motoId: number;
  raceClass?: string | null;
  position: number | null;
  points?: number | null;
  dnf?: boolean | null;
  dns?: boolean | null;
  lowerIsBetter?: boolean | null;
};

/**
 * A class's races (practice excluded) in running order: every finished or
 * running race, plus any other race that already has results.
 */
export function classRaces<M extends WidgetMoto>(motos: M[], results: WidgetResult[], raceClass: string): M[] {
  const withResults = new Set(results.filter(r => r.raceClass === raceClass).map(r => r.motoId));
  return motos
    .filter(m => m.type !== "practice")
    .filter(m => m.raceClass === raceClass || (m.raceClass == null && withResults.has(m.id)))
    .filter(m => m.status === "completed" || m.status === "in_progress" || withResults.has(m.id))
    .sort((a, b) => (a.motoNumber ?? 0) - (b.motoNumber ?? 0) || a.id - b.id);
}

/** A race's tab label: its name without the class in front ("250 B Heat 1" → "Heat 1"). */
export function raceLabel(moto: WidgetMoto, raceClass: string, index: number): string {
  const name = (moto.name ?? "").trim();
  if (!name) return `Moto ${index + 1}`;
  const prefix = raceClass.trim();
  if (prefix && name.toLowerCase().startsWith(prefix.toLowerCase())) {
    const rest = name.slice(prefix.length).replace(/^[\s:·–-]+/, "").trim();
    if (rest) return rest;
  }
  return name;
}

/** One race's results in finishing order: finishers by position, then DNF, then DNS. */
export function raceRows<R extends WidgetResult>(results: R[], motoId: number, raceClass?: string): R[] {
  const rank = (r: R) => (r.dns ? 2 : r.dnf ? 1 : 0);
  return results
    .filter(r => r.motoId === motoId && (raceClass == null || r.raceClass == null || r.raceClass === raceClass))
    .sort((a, b) => rank(a) - rank(b) || (a.position ?? 9999) - (b.position ?? 9999));
}

/**
 * One class's overall standings with every rider in it. When a main event has
 * finished, its order decides the top places and everyone who didn't race it
 * follows, ranked by their other races (heats, LCQ); otherwise all races count
 * (points, or Olympic scoring when lowerIsBetter). Returns one row per rider,
 * the row's `position` replaced by the overall place.
 */
export function classOverallRows<R extends WidgetResult>(
  results: R[],
  motos: WidgetMoto[],
  raceClass: string,
): R[] {
  const races = classRaces(motos, results, raceClass).filter(m => m.status === "completed");
  const raceIds = races.map(m => m.id);
  const classRows = results.filter(r => r.raceClass === raceClass && (raceIds.length === 0 || raceIds.includes(r.motoId)));
  const lowerIsBetter = classRows.some(r => r.lowerIsBetter);

  const main = [...races].reverse().find(m => m.type === "main");
  if (!main) {
    return rankClassOverall(classRows, lowerIsBetter, raceIds.length ? raceIds : undefined)
      .map(e => ({ ...e.result, position: e.position }));
  }

  const mainRows = raceRows(classRows, main.id);
  const inMain = new Set(mainRows.map(r => r.riderId));
  const top = mainRows.map((r, i) => ({ ...r, position: i + 1 }));
  const otherIds = raceIds.filter(id => id !== main.id);
  const rest = rankClassOverall(
    classRows.filter(r => !inMain.has(r.riderId) && r.motoId !== main.id),
    lowerIsBetter,
    otherIds.length ? otherIds : undefined,
  ).map(e => ({ ...e.result, position: top.length + e.position }));
  return [...top, ...rest];
}
