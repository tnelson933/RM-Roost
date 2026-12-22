import { test } from "node:test";
import assert from "node:assert/strict";
import { MINOR_NEEDS_GUARDIAN, waiverCoverage, waiverSignerProblem } from "./waiverSigner";

const today = "2026-12-22";

test("under 18, only a parent or guardian can sign", () => {
  assert.equal(waiverSignerProblem(["2010-05-05"], "self", today), MINOR_NEEDS_GUARDIAN);
  assert.equal(waiverSignerProblem(["05/05/2010"], undefined, today), MINOR_NEEDS_GUARDIAN);
  assert.equal(waiverSignerProblem(["2010-05-05"], "guardian", today), null);
  // Turns 18 tomorrow: still a minor today.
  assert.equal(waiverSignerProblem(["2008-12-23"], "self", today), MINOR_NEEDS_GUARDIAN);
  assert.equal(waiverSignerProblem(["2008-12-22"], "self", today), null);
  // An adult date typed over a child's saved one doesn't get around it.
  assert.equal(waiverSignerProblem(["1990-01-01", "2010-05-05"], "self", today), MINOR_NEEDS_GUARDIAN);
  assert.equal(waiverSignerProblem([null, undefined, ""], "self", today), null);
});

test("a parent's own signature doesn't cover their child on the same email", () => {
  const signed = waiverCoverage([{ registrationRiderId: null, signerEmail: "Family@example.test", signerType: "self", minorRiderName: null }], today);
  const parent = { id: 1, name: "Pat Rider", email: "family@example.test", dateOfBirth: "1985-01-01" };
  const child = { id: 2, name: "Avery Rider", email: "family@example.test", dateOfBirth: "2014-01-01" };
  assert.equal(signed(parent), true);
  assert.equal(signed(child), false);
  const guardian = waiverCoverage([{ registrationRiderId: null, signerEmail: "family@example.test", signerType: "guardian", minorRiderName: " avery  RIDER " }], today);
  assert.equal(guardian(child), true);
  assert.equal(guardian(parent), false);
  assert.equal(waiverCoverage([{ registrationRiderId: 2, signerEmail: "x@example.test", signerType: "self", minorRiderName: null }], today)(child), true);
});
