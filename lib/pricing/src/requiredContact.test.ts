import assert from "node:assert/strict";
import { test } from "node:test";
import { missingContact } from "./requiredContact";

const full = { streetAddress: "1 Track Rd", city: "Tooele", homeState: "UT", zip: "84074", emergencyContact: "Test Contact", emergencyPhone: "801-555-0100" };

test("a full address and emergency contact pass", () => assert.deepEqual(missingContact(full), {}));

test("blank, spaces-only and absent fields are each named", () => {
  assert.deepEqual(Object.keys(missingContact({ ...full, city: "  ", emergencyPhone: "" })), ["city", "emergencyPhone"]);
  assert.equal(Object.keys(missingContact({})).length, 6);
});
