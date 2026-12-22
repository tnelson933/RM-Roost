import { db, eventsTable, raceGasCreditsTable, ridersTable, storeCreditConsentsTable } from "@workspace/db";
import { and, desc, eq, inArray, notInArray } from "drizzle-orm";
import { ageOn } from "./riderResume";
import { gatherRaceGasCredits, HANDED_OVER, missingRaceGasFields, raceGasSettings, sendRaceGasCredits } from "./raceGasCredits";
import { logger } from "./logger";

/**
 * A rider's say over store credits (Race Gas). Rocky Mountain ATV/MC needs the
 * rider's name, mailing address and email to add a credit, so nothing is shared
 * until the rider agrees; a parent or guardian decides for anyone under 18
 * (owner, 2026-12-22). Riders can change their mind; details already with the
 * store can't be called back from here.
 */

/** Change this when the wording riders agree to changes. */
export const STORE_CREDIT_WORDING = "2026-12-22";

type Rider = typeof ridersTable.$inferSelect;
export type ConsentChoice = "yes" | "no";

/** Why this answer can't be taken, or null. */
export function consentProblem(rider: { dateOfBirth: string | null }, choice: ConsentChoice, asGuardian: boolean, today: string): string | null {
  if (choice === "no") return null;
  const age = ageOn(rider.dateOfBirth, today);
  if (age == null) return "Add the rider's date of birth to their profile first.";
  if (age < 18 && !asGuardian) return "This rider is under 18, so their parent or guardian has to agree.";
  return null;
}

export async function recordConsent(rider: Rider, choice: ConsentChoice, opts: { asGuardian: boolean; source: "registration" | "profile"; riderAccountId: number | null }): Promise<string | null> {
  const today = new Date().toISOString().slice(0, 10);
  const problem = consentProblem(rider, choice, opts.asGuardian, today);
  if (problem) return problem;
  const minor = (ageOn(rider.dateOfBirth, today) ?? 99) < 18;
  await db.transaction(async (tx) => {
    await tx.update(ridersTable).set({ storeCreditConsent: choice }).where(eq(ridersTable.id, rider.id));
    await tx.insert(storeCreditConsentsTable).values({
      riderId: rider.id, choice, givenAs: minor ? "guardian" : "self", source: opts.source, riderAccountId: opts.riderAccountId, wording: STORE_CREDIT_WORDING,
    });
  });
  await refreshRiderCredits(rider.id);
  return null;
}

/** Applies the rider's current answer (and profile) to the credits not yet with the store. */
async function refreshRiderCredits(riderId: number): Promise<void> {
  const waiting = await db.select({ eventId: raceGasCreditsTable.eventId }).from(raceGasCreditsTable)
    .where(and(eq(raceGasCreditsTable.riderId, riderId), notInArray(raceGasCreditsTable.status, HANDED_OVER)));
  for (const { eventId } of waiting) {
    try {
      await gatherRaceGasCredits(eventId, riderId);
      await sendRaceGasCredits(eventId);
    } catch (err: any) {
      logger.warn({ eventId, err: err?.message }, "[race-gas] refresh after consent failed");
    }
  }
}

export type RiderCreditState = "added" | "on_the_way" | "needs_ok" | "needs_info";

/** What a credit's status means to the rider. */
export function riderCreditState(status: string): RiderCreditState {
  if (status === "sent") return "added";
  if (status === "needs_consent") return "needs_ok";
  if (status === "missing_info") return "needs_info";
  return "on_the_way";
}

/** The store credits page: each rider's answer and their credits. */
export async function storeCreditsFor(riderIds: number[]) {
  const { amount, showToRiders } = await raceGasSettings();
  if (!showToRiders || riderIds.length === 0) return { enabled: showToRiders, amount: Number(amount), riders: [] };
  const today = new Date().toISOString().slice(0, 10);
  const riders = await db.select().from(ridersTable).where(inArray(ridersTable.id, riderIds)).orderBy(ridersTable.id);
  const credits = await db.select({ riderId: raceGasCreditsTable.riderId, eventId: raceGasCreditsTable.eventId, amount: raceGasCreditsTable.amount, status: raceGasCreditsTable.status, eventName: eventsTable.name, eventDate: eventsTable.date })
    .from(raceGasCreditsTable).innerJoin(eventsTable, eq(raceGasCreditsTable.eventId, eventsTable.id))
    .where(inArray(raceGasCreditsTable.riderId, riderIds)).orderBy(desc(eventsTable.date));
  return {
    enabled: true,
    amount: Number(amount),
    riders: riders.map((r) => ({
      riderId: r.id,
      name: `${r.firstName} ${r.lastName}`.trim(),
      isMinor: (ageOn(r.dateOfBirth, today) ?? 99) < 18,
      consent: r.storeCreditConsent === "yes" || r.storeCreditConsent === "no" ? r.storeCreditConsent : null,
      missing: missingRaceGasFields({ firstName: r.firstName, lastName: r.lastName, streetAddress: r.streetAddress, city: r.city, state: r.homeState, zip: r.zip, email: r.email }),
      credits: credits.filter((c) => c.riderId === r.id).map((c) => ({ eventId: c.eventId, eventName: c.eventName, eventDate: String(c.eventDate).slice(0, 10), amount: Number(c.amount), state: riderCreditState(c.status) })),
    })),
  };
}
