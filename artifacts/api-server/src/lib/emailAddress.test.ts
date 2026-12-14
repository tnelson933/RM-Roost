import test from "node:test";
import assert from "node:assert/strict";
import { isEmailAddress } from "./emailAddress";

test("real addresses pass", () => {
  for (const ok of ["dan@club.com", "Dan.Thomas+staff@mail.example.org", "  a@b.io  "]) assert.equal(isEmailAddress(ok), true, ok);
});

test("not-an-email and friends are refused", () => {
  for (const bad of ["not-an-email", "dan@club", "@club.com", "dan @club.com", "dan@club.c", "a<b>@c.com", "", null, 5]) {
    assert.equal(isEmailAddress(bad), false, String(bad));
  }
  assert.equal(isEmailAddress(`${"a".repeat(250)}@b.com`), false);
});
