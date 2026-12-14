import test from "node:test";
import assert from "node:assert/strict";
import { checkRiderFields, checkPostalCode, checkBikeYear, checkBirthDate, checkEventName, validateEventInput } from "./validateInput";

test("QA batch 4 values are refused with a plain message", () => {
  assert.match(checkRiderFields({ firstName: "a".repeat(320) }) ?? "", /First name can be at most 60/);
  assert.match(checkRiderFields({ phone: "abc" }) ?? "", /valid phone number/);
  assert.match(checkRiderFields({ dateOfBirth: "13/45/1990" }) ?? "", /date like/);
  assert.match(checkRiderFields({ zip: "abcde" }) ?? "", /ZIP/);
  assert.match(checkRiderFields({ bikeYear: "abcd" }) ?? "", /Bike year/);
  assert.match(checkRiderFields({ bikeBrand: "m".repeat(320) }) ?? "", /Bike make can be at most 60/);
  assert.match(checkEventName("x".repeat(360)) ?? "", /120 characters/);
  assert.match(validateEventInput({ minLapMs: -60000 }) ?? "", /minimum lap time/);
});

test("ordinary values pass, blanks pass, masked lookups pass", () => {
  assert.equal(checkRiderFields({ firstName: "Dan", phone: "801-555-0100", dateOfBirth: "2008-05-21", zip: "84101", bikeYear: "2024", bikeBrand: "KTM" }), null);
  assert.equal(checkRiderFields({ phone: "", zip: null, bikeYear: undefined }), null);
  assert.equal(checkRiderFields({ phone: "***-***-0100" }), null);
  assert.equal(checkPostalCode("84101-1234"), null);
  assert.equal(checkPostalCode("T2P 1J9"), null);
  assert.equal(checkBikeYear(String(new Date().getFullYear() + 1)), null);
  assert.equal(validateEventInput({ minLapMs: 60000 }), null);
  assert.equal(validateEventInput({ minLapMs: null }), null);
});

test("an unchanged stored value doesn't block an unrelated edit", () => {
  const stored = { phone: "abc", zip: "abcde", firstName: "Dan" };
  assert.equal(checkRiderFields({ phone: "abc", zip: "abcde", firstName: "Daniel" }, stored), null);
  assert.match(checkRiderFields({ phone: "xyz" }, stored) ?? "", /valid phone number/);
});

test("a future birth date says so", () => {
  assert.equal(checkBirthDate("2999-01-01"), "Date of birth can't be in the future.");
});
