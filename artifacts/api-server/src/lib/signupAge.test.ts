import assert from "node:assert/strict";
import test from "node:test";
import { signupAgeProblem, UNDER_AGE_CODE } from "./signupAge";

const today = "2026-12-23";

test("13 and older can create an account, from the birthday itself", () => {
  assert.equal(signupAgeProblem("2013-12-23", today), null, "13 today");
  assert.equal(signupAgeProblem("12/23/2013", today), null, "US date");
  assert.equal(signupAgeProblem("1980-05-01", today), null);
});

test("under 13 can't, however the date is written", () => {
  for (const d of ["2013-12-24", "12/24/2013", "2020-01-01", " 2020-01-01 "]) {
    assert.equal(signupAgeProblem(d, today)?.code, UNDER_AGE_CODE, d);
  }
});

test("a missing or unreadable date is refused, and can be corrected", () => {
  for (const d of [undefined, null, "", "  ", "abc", "02/30/2000", "05/2000", "2999-01-01", "1800-01-01", 19800501, ["1980-05-01"], { y: 1980 }]) {
    const p = signupAgeProblem(d, today);
    assert.ok(p, JSON.stringify(d));
    assert.equal(p!.code, undefined, JSON.stringify(d));
  }
});
