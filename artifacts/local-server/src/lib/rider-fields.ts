// Copy of the cloud's rider and bike field checks (api-server/src/lib/validateInput.ts),
// so the offline server refuses the same input. Keep the two in step.

const isBlank = (v: unknown) => v === undefined || v === null || v === "";
/** Masked values from a public rider lookup (***-***-0100) come back unchanged. */
const isMaskedValue = (v: unknown) => typeof v === "string" && v.includes("*");

/** YYYY-MM-DD that is a real calendar date. */
export function isCalendarDate(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const day = value.substring(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const d = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(day);
}

/** Birthdate as YYYY-MM-DD or MM/DD/YYYY, not in the future, after 1900. */
/** A phone number: digits with the usual + ( ) . - and spaces, 7-15 digits. Blank is allowed. */
export function checkPhone(value: unknown, label = "phone number"): string | null {
  if (isBlank(value)) return null;
  const text = String(value).trim();
  if (!text) return null;
  const digits = text.replace(/\D/g, "").length;
  if (!/^[0-9+().\-\s]{7,30}$/.test(text) || digits < 7 || digits > 15) {
    return `Enter a valid ${label}, or leave it blank.`;
  }
  return null;
}

export function checkBirthDate(value: unknown): string | null {
  if (isBlank(value)) return null;
  const text = String(value).trim();
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  const iso = us ? `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}` : text;
  if (!isCalendarDate(iso)) return "Date of birth must be a date like 2008-05-21";
  const day = iso.substring(0, 10);
  if (day > new Date().toISOString().substring(0, 10)) return "Date of birth can't be in the future.";
  if (day < "1900-01-01") return "Date of birth isn't a valid birthdate";
  return null;
}

/**
 * Rider and bike fields typed on the website, the app and the organizer pages
 * (QA batch 4). Absent or blank values pass. With `stored`, a field is only
 * checked when it differs from what's saved, so an old value can't block an
 * unrelated edit.
 */
export function checkRiderFields(body: Record<string, unknown>, stored?: Record<string, unknown> | null): string | null {
  const changed = (key: string) => {
    const v = body[key];
    if (isBlank(v) || isMaskedValue(v)) return false;
    return !stored || String(v).trim() !== String(stored[key] ?? "").trim();
  };
  const text = (key: string) => String(body[key]).trim();
  const tooLong = (key: string, label: string, max: number) =>
    changed(key) && text(key).length > max ? `${label} can be at most ${max} characters.` : null;
  return (
    tooLong("firstName", "First name", 60) ??
    tooLong("lastName", "Last name", 60) ??
    (changed("phone") ? checkPhone(body.phone) : null) ??
    (changed("emergencyPhone") ? checkPhone(body.emergencyPhone, "emergency contact phone") : null) ??
    (changed("dateOfBirth") ? checkBirthDate(body.dateOfBirth) : null) ??
    (changed("zip") ? checkPostalCode(body.zip) : null) ??
    tooLong("bikeManufacturer", "Bike make", 60) ??
    tooLong("bikeBrand", "Bike make", 60) ??
    tooLong("bikeModel", "Bike model", 60) ??
    (changed("bikeYear") ? checkBikeYear(body.bikeYear) : null) ??
    // A bike saved on its own (make/model/year keys of the garage routes).
    tooLong("make", "Bike make", 60) ??
    tooLong("model", "Bike model", 60) ??
    (changed("year") ? checkBikeYear(body.year) : null)
  );
}

/** ZIP or postal code: 3-10 letters, digits, spaces or hyphens with at least one digit ("abcde" is refused). */
export function checkPostalCode(value: unknown): string | null {
  if (isBlank(value)) return null;
  const t = String(value).trim();
  return /^[A-Za-z0-9 -]{3,10}$/.test(t) && /\d/.test(t) ? null : "Enter a valid ZIP code, like 84101.";
}

/** A model year: four digits from 1900 to next year. */
export function checkBikeYear(value: unknown): string | null {
  if (isBlank(value)) return null;
  const t = String(value).trim();
  const y = Number(t);
  const max = new Date().getFullYear() + 1;
  return /^\d{4}$/.test(t) && y >= 1900 && y <= max ? null : `Bike year must be a year like ${max - 1}.`;
}

