import assert from "node:assert/strict";
import test from "node:test";

import { AI_CONSENT_VERSION, aiConsentKey, consentGiven, consentRecord } from "./aiConsent";

test("only a saved yes to the current version counts", () => {
  assert.equal(consentGiven(consentRecord(new Date())), true);
  for (const saved of [null, "", "true", "not json", "null", "{}", JSON.stringify({ allowed: false, version: AI_CONSENT_VERSION }),
    JSON.stringify({ allowed: true }), JSON.stringify({ allowed: true, version: AI_CONSENT_VERSION - 1 })]) {
    assert.equal(consentGiven(saved), false, String(saved));
  }
});

test("each account answers for itself", () => {
  assert.notEqual(aiConsentKey(1), aiConsentKey(2));
});
