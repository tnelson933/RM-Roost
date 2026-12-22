/**
 * What a rider (or a minor's parent) agrees to. Same words on the website and in
 * the rider app (rider-app/lib/storeCredit.ts); change STORE_CREDIT_WORDING in
 * api-server/src/lib/storeCredit.ts with it.
 */
export function storeCreditAgreement(name: string, isMinor: boolean): string {
  const who = name.trim() || "this rider";
  return isMinor
    ? `I'm the parent or legal guardian of ${who}. RM Roost may share their name, mailing address and email with Rocky Mountain ATV/MC so it can add their store credits.`
    : `RM Roost may share my name, mailing address and email with Rocky Mountain ATV/MC so it can add my store credits.`;
}
