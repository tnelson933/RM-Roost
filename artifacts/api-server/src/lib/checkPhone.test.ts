import test from "node:test";
import assert from "node:assert/strict";
import { checkPhone, isCalendarDate } from "./validateInput";

test("phone numbers people really type pass; blanks too", () => {
  for (const ok of ["801-555-1234", "(801) 555 1234", "+1 801.555.1234", "8015551234", "", null, undefined]) {
    assert.equal(checkPhone(ok), null, String(ok));
  }
});

test("letters and too-short or too-long numbers are refused", () => {
  for (const bad of ["abcxyz", "555-12", "801-555-1234 ext 9", "1234567890123456"]) {
    assert.match(checkPhone(bad) ?? "", /valid phone number/, bad);
  }
  assert.match(checkPhone("abc", "emergency contact phone") ?? "", /emergency contact phone/);
});

test("service dates must be real calendar dates", () => {
  assert.equal(isCalendarDate("2026-13-40"), false);
  assert.equal(isCalendarDate("2026-02-30"), false);
  assert.equal(isCalendarDate("2026-05-21"), true);
});
