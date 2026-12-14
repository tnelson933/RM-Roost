import test from "node:test";
import assert from "node:assert/strict";
import { mentionsStripeIds, scrubStripeIds } from "./stripeErrors";

const raw = "The provided key 'pk_test_51AbCdEf***wxyz' does not have access to account 'acct_1QzYxWvU' (or that account does not exist).";

test("Stripe key and account ids are cut to their prefixes", () => {
  const out = scrubStripeIds(raw);
  assert.equal(out, "The provided key 'pk_test_…' does not have access to account 'acct_…' (or that account does not exist).");
  assert.doesNotMatch(out, /51AbCdEf|1QzYxWvU/);
});

test("account problems are recognised; card problems are not", () => {
  assert.equal(mentionsStripeIds(raw), true);
  assert.equal(mentionsStripeIds("Your card was declined."), false);
  assert.equal(mentionsStripeIds("Your card has insufficient funds."), false);
});
