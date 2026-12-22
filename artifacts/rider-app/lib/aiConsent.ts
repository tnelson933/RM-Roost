/**
 * The rider's permission to send their details to the outside AI company behind
 * Rocky, training plans and maintenance schedules (Apple guideline 5.1.2(i): say who
 * gets personal data and ask first). Kept on the phone, per account.
 *
 * Raise AI_CONSENT_VERSION when what we send, or who gets it, changes: everyone is
 * then asked again.
 */
export const AI_CONSENT_VERSION = 1;

export const aiConsentKey = (accountId: number) => `ai_consent_${accountId}`;

export const AI_COMPANY = "Anthropic";

/** What the AI features send, as shown to the rider. Keep it in step with
 *  riderContextRef (context/RockyChatContext.tsx) and the /rider AI routes. */
export const AI_DATA_SENT = [
  "What you type, and your recent chat with Rocky",
  "Your name, bike, riding experience, race types, number of events and best finish",
  "Your bike's maintenance list, and Rocky's notes from past chats",
] as const;

/** True only for a saved yes to the current version; anything else means ask. */
export function consentGiven(saved: string | null): boolean {
  if (!saved) return false;
  try {
    const v = JSON.parse(saved);
    return v?.allowed === true && v.version === AI_CONSENT_VERSION;
  } catch {
    return false;
  }
}

export function consentRecord(now: Date): string {
  return JSON.stringify({ allowed: true, version: AI_CONSENT_VERSION, at: now.toISOString() });
}
