// Every online registration needs a mailing address and an emergency contact
// (owner decision 2026-12-16). One list for the website, the rider app and the server.

export const REQUIRED_CONTACT = {
  streetAddress: "Enter a street address.",
  city: "Enter a city.",
  homeState: "Choose a state.",
  zip: "Enter a ZIP code.",
  emergencyContact: "Enter an emergency contact's name.",
  emergencyPhone: "Enter an emergency contact's phone number.",
} as const;

export type RequiredContactField = keyof typeof REQUIRED_CONTACT;

/** The required contact fields that are blank, each with what to tell the rider. */
export function missingContact(values: Partial<Record<RequiredContactField, unknown>>): Partial<Record<RequiredContactField, string>> {
  const missing: Partial<Record<RequiredContactField, string>> = {};
  for (const [field, message] of Object.entries(REQUIRED_CONTACT) as Array<[RequiredContactField, string]>) {
    if (!String(values[field] ?? "").trim()) missing[field] = message;
  }
  return missing;
}
