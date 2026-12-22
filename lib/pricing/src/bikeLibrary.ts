// The bike library: riders pick a bike by year, then make, then model instead of
// typing it. RM Roost admins manage the list (website → Admin → Bikes). One set of
// rules for the website, the rider app and the server.

export interface LibraryBike {
  /** "Dirt Bike" or "Quad". */
  category: string;
  make: string;
  model: string;
  yearStart: number;
  /** Null while it is still made. */
  yearEnd: number | null;
}

/** Makes riders write another way, by key. */
const MAKE_ALIASES: Record<string, string> = {
  kawi: "kawasaki",
  husky: "husqvarna",
  husq: "husqvarna",
  gas: "gasgas",
  tm: "tmracing",
};

/** "YZ 250F", "yz250f" and "YZ-250F" are one bike. */
export function modelKey(model: string | null | undefined): string {
  return (model ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** "Gas Gas" and "GASGAS" are one make. */
export function makeKey(make: string | null | undefined): string {
  const key = modelKey(make);
  return MAKE_ALIASES[key] ?? key;
}

const covers = (b: LibraryBike, year: number) => b.yearStart <= year && (b.yearEnd == null || b.yearEnd >= year);
const natural = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });

/** Newest model year on sale: makers sell next year's bikes this year. */
export const newestBikeYear = (now = new Date()): number => now.getFullYear() + 1;

/** Years with at least one bike, newest first. */
export function bikeYears(bikes: LibraryBike[], now = new Date()): number[] {
  if (bikes.length === 0) return [];
  const years: number[] = [];
  const oldest = Math.min(...bikes.map(b => b.yearStart));
  for (let y = newestBikeYear(now); y >= oldest; y--) if (bikes.some(b => covers(b, y))) years.push(y);
  return years;
}

/** Makes sold that year, A to Z. */
export function bikeMakes(bikes: LibraryBike[], year: number): string[] {
  return [...new Set(bikes.filter(b => covers(b, year)).map(b => b.make))].sort(natural);
}

/** That make's models for the year, by category (dirt bikes, then quads). */
export function bikeModels(bikes: LibraryBike[], year: number, make: string): Array<{ category: string; models: string[] }> {
  const wanted = makeKey(make);
  const groups = new Map<string, Set<string>>();
  for (const b of bikes) {
    if (!covers(b, year) || makeKey(b.make) !== wanted) continue;
    if (!groups.has(b.category)) groups.set(b.category, new Set());
    groups.get(b.category)!.add(b.model);
  }
  return [...groups].sort(([a], [b]) => natural(a, b))
    .map(([category, models]) => ({ category, models: [...models].sort(natural) }));
}

/** The library's own entry for a bike a rider typed, however they wrote it. */
export function findLibraryBike<T extends LibraryBike>(
  bikes: T[],
  typed: { year: string | number | null | undefined; make: string | null | undefined; model: string | null | undefined },
): T | null {
  const year = Number(typed.year);
  const make = makeKey(typed.make);
  const model = modelKey(typed.model);
  if (!Number.isInteger(year) || !make || !model) return null;
  return bikes.find(b => covers(b, year) && makeKey(b.make) === make && modelKey(b.model) === model) ?? null;
}

/** What a rider picked, or typed after "My bike isn't listed". */
export interface BikeChoice {
  year: string;
  make: string;
  model: string;
  notListed: boolean;
}

export const NO_BIKE: BikeChoice = { year: "", make: "", model: "", notListed: false };

/** What is still missing, or null when the bike can be saved. */
export function bikeChoiceProblem(c: BikeChoice, now = new Date()): string | null {
  const year = c.year.trim();
  if (!year) return c.notListed ? "Enter the bike's year." : "Choose the bike's year.";
  if (!/^\d{4}$/.test(year) || Number(year) < 1900 || Number(year) > newestBikeYear(now)) return `Enter a year like ${newestBikeYear(now) - 1}.`;
  if (!c.make.trim()) return c.notListed ? "Enter the bike's make." : "Choose the bike's make.";
  if (!c.model.trim()) return c.notListed ? "Enter the bike's model." : "Choose the bike's model.";
  return null;
}
