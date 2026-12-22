import { db, bikeLibraryTable, bikeRequestsTable } from "@workspace/db";
import { findLibraryBike, makeKey, modelKey, newestBikeYear } from "@workspace/pricing/bikeLibrary";
import { and, count, eq } from "drizzle-orm";

/** Bikes one account can have waiting for an answer; past this, bikes still save but aren't requested. */
const MAX_PENDING_PER_ACCOUNT = 20;

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export interface TypedBike { year: string; make: string; model: string }

/**
 * A bike typed after "My bike isn't listed": the library's own names when it is
 * listed after all ("gas gas mc250f"), so no one has to answer a request for it.
 */
export async function resolveTypedBike(typed: TypedBike): Promise<{ bike: TypedBike; listed: boolean }> {
  const match = findLibraryBike(await db.select().from(bikeLibraryTable), typed);
  return match ? { bike: { year: typed.year, make: match.make, model: match.model }, listed: true } : { bike: typed, listed: false };
}

/** Ask the admins to add a bike (Admin → Bikes). Asking twice for the same rider and bike keeps one request. */
export async function requestBike(input: TypedBike & { riderAccountId: number; riderId: number }): Promise<void> {
  const pending = await db.select().from(bikeRequestsTable)
    .where(and(eq(bikeRequestsTable.riderId, input.riderId), eq(bikeRequestsTable.status, "pending")));
  const year = Number(input.year);
  if (pending.some(p => p.year === year && makeKey(p.make) === makeKey(input.make) && modelKey(p.model) === modelKey(input.model))) return;
  const [{ n }] = await db.select({ n: count() }).from(bikeRequestsTable)
    .where(and(eq(bikeRequestsTable.riderAccountId, input.riderAccountId), eq(bikeRequestsTable.status, "pending")));
  if (Number(n) >= MAX_PENDING_PER_ACCOUNT) return;
  await db.insert(bikeRequestsTable).values({
    riderAccountId: input.riderAccountId, riderId: input.riderId, year, make: input.make, model: input.model,
  });
}

// ── Admin form ──────────────────────────────────────────────────────────────

export const BIKE_CATEGORIES = ["Dirt Bike", "Quad"] as const;

export interface BikeInput {
  category: string; make: string; model: string; makeKey: string; modelKey: string;
  racingClass: string | null; cc: string | null; stroke: string | null; yearStart: number; yearEnd: number | null;
}

/**
 * The bike an admin typed, checked. `makes` are the library's makes: a new bike
 * takes the spelling already used ("Gas Gas" joins "GASGAS").
 */
export function parseBikeInput(body: any, makes: string[], now = new Date()): BikeInput | { error: string } {
  const category = text(body?.category);
  if (!(BIKE_CATEGORIES as readonly string[]).includes(category)) return { error: "Choose Dirt Bike or Quad." };
  const typedMake = text(body?.make);
  const model = text(body?.model);
  if (!makeKey(typedMake)) return { error: "Enter the make." };
  if (!modelKey(model)) return { error: "Enter the model." };
  if (typedMake.length > 60 || model.length > 60) return { error: "Keep the make and model under 60 characters each." };
  const optional = { racingClass: text(body?.racingClass), cc: text(body?.cc), stroke: text(body?.stroke) };
  if (Object.values(optional).some(v => v.length > 60)) return { error: "Keep each detail under 60 characters." };
  const newest = newestBikeYear(now) + 1;
  const isYear = (y: number) => Number.isInteger(y) && y >= 1900 && y <= newest;
  const blank = (v: unknown) => v == null || String(v).trim() === "";
  const yearStart = blank(body?.yearStart) ? NaN : Number(body.yearStart);
  const yearEnd = blank(body?.yearEnd) ? null : Number(body.yearEnd);
  if (!isYear(yearStart)) return { error: `Enter the first year as a year from 1900 to ${newest}.` };
  if (yearEnd != null && !isYear(yearEnd)) return { error: `Enter the last year as a year from 1900 to ${newest}, or leave it blank if it's still made.` };
  if (yearEnd != null && yearEnd < yearStart) return { error: "The last year can't be before the first year." };
  const make = makes.find(m => makeKey(m) === makeKey(typedMake)) ?? typedMake;
  return {
    category, make, model, makeKey: makeKey(make), modelKey: modelKey(model),
    racingClass: optional.racingClass || null, cc: optional.cc || null, stroke: optional.stroke || null, yearStart, yearEnd,
  };
}

/** The library bike already covering some of the same years, if any. */
export function overlappingBike<T extends { id: number; makeKey: string; modelKey: string; yearStart: number; yearEnd: number | null }>(
  bikes: T[], input: BikeInput, exceptId?: number,
): T | null {
  return bikes.find(b => b.id !== exceptId && b.makeKey === input.makeKey && b.modelKey === input.modelKey
    && b.yearStart <= (input.yearEnd ?? Infinity) && input.yearStart <= (b.yearEnd ?? Infinity)) ?? null;
}
