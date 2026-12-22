/**
 * Who may sign a rider's liability waiver, and whose waiver a signature counts
 * for. A rider under 18 can't sign their own: a parent or legal guardian does
 * (owner, 2026-12-22). Both servers use this. Signatures already on file are
 * legal records and stay as they are.
 */

/**
 * Age in whole years; null when unknown or unreadable. Birth dates are saved as
 * typed: "YYYY-MM-DD", or the US "MM/DD/YYYY" that the registration forms ask for
 * (checkBirthDate accepts both). Reading only the first form treated a child
 * entered the US way as an adult, so their profile wasn't private.
 */
export function ageOn(dateOfBirth: string | null | undefined, todayYmd: string): number | null {
  const text = (dateOfBirth ?? "").trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
  const us = iso ? null : /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (!iso && !us) return null;
  const [y, mo, d] = iso ? [+iso[1], +iso[2], +iso[3]] : [+us![3], +us![1], +us![2]];
  const [ty, tmo, td] = [+todayYmd.slice(0, 4), +todayYmd.slice(5, 7), +todayYmd.slice(8, 10)];
  return ty - y - (tmo < mo || (tmo === mo && td < d) ? 1 : 0);
}

/** Today, or the event day if that's all there is: under 18 when signing is what counts. */
export function isMinorOn(dateOfBirth: string | null | undefined, todayYmd: string): boolean {
  const age = ageOn(dateOfBirth, todayYmd);
  return age != null && age < 18;
}

export const MINOR_NEEDS_GUARDIAN = "This rider is under 18, so a parent or legal guardian has to sign the waiver.";

/**
 * Why this signature can't be taken, or null. Pass every birth date known for the
 * rider (typed on the form and saved on the profile): if either says under 18, a
 * guardian signs. An unknown age relies on the signer stating they're 18 or older.
 */
export function waiverSignerProblem(birthDates: Array<string | null | undefined>, signerType: string | null | undefined, todayYmd: string): string | null {
  return signerType !== "guardian" && birthDates.some((d) => isMinorOn(d, todayYmd)) ? MINOR_NEEDS_GUARDIAN : null;
}

export interface WaiverSignature {
  registrationRiderId: number | null;
  signerEmail: string;
  signerType: string | null;
  minorRiderName: string | null;
}

const normName = (n: string) => n.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Has this rider's waiver been signed? By the entry it's linked to; failing that,
 * an adult by their email and a child by the name the guardian gave. A parent's own
 * signature never covers a child who shares their email.
 */
export function waiverCoverage(signatures: WaiverSignature[], todayYmd: string) {
  const riders = new Set<number>();
  const emails = new Set<string>();
  const minors = new Set<string>();
  for (const s of signatures) {
    if (s.registrationRiderId != null) riders.add(s.registrationRiderId);
    else if (s.signerType !== "guardian") emails.add(s.signerEmail.trim().toLowerCase());
    else if (s.minorRiderName) minors.add(normName(s.minorRiderName));
  }
  return (rider: { id: number; name: string; email: string | null; dateOfBirth: string | null }): boolean =>
    riders.has(rider.id)
    || minors.has(normName(rider.name))
    || (!!rider.email && !isMinorOn(rider.dateOfBirth, todayYmd) && emails.has(rider.email.trim().toLowerCase()));
}
