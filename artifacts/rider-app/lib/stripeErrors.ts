// Stripe's raw errors can quote the publishable key and the club's account id
// ("The provided key 'pk_test_…' does not have access to account 'acct_…'").
// Riders see a plain message instead; RM Roost gets the details, ids shortened.

export const SETUP_FAILED = "Card payments for this event aren't working right now. Your entry isn't held until it's paid. Contact the event organizer.";

const ID = /\b((?:pk|sk|rk)_(?:test|live)_|acct_)[A-Za-z0-9*…]*/g;

/** True when the text names a Stripe key or account: a setup problem, not the rider's card. */
export function mentionsStripeIds(text: string): boolean {
  return new RegExp(ID.source).test(text);
}

/** Keeps only each id's prefix, e.g. "pk_test_…", "acct_…". */
export function scrubStripeIds(text: string): string {
  return text.replace(ID, "$1…");
}
