import assert from "node:assert/strict";
import { test } from "node:test";
import { saveBirthDate, showBirthDate, typeBirthDate, typedBirthDateProblem } from "./birthDate";

/** Types one character at a time at the end of the box, as a rider does. */
const type = (keys: string, from = "") => [...keys].reduce((box, k) => typeBirthDate(box + k, box), from);

test("digits alone get their slashes", () => {
  assert.equal(type("05"), "05/");
  assert.equal(type("0521"), "05/21/");
  assert.equal(type("05212008"), "05/21/2008");
  assert.equal(type("052120089"), "05/21/2008");
  assert.equal(type("12312010"), "12/31/2010");
});

test("typing the slashes or skipping the zeros also works", () => {
  assert.equal(type("05/21/2008"), "05/21/2008");
  assert.equal(type("5/21/2008"), "05/21/2008");
  assert.equal(type("5/4/2008"), "05/04/2008");
  assert.equal(type("1/2/2008"), "01/02/2008");
  assert.equal(type("1-2-2008"), "01/02/2008");
});

test("backspace clears the whole box without getting stuck on a slash", () => {
  let box = "05/21/2008";
  for (let n = 0; n < 10; n++) box = typeBirthDate(box.slice(0, -1), box);
  assert.equal(box, "");
  assert.equal(typeBirthDate("05", "05/"), "05");
  assert.equal(type("2", "05"), "05/2");
});

test("a digit can be fixed in the middle", () => {
  const cut = typeBirthDate("05/2/2008", "05/21/2008");
  assert.equal(cut, "05/2/2008");
  assert.equal(typeBirthDate("05/25/2008", cut), "05/25/2008");
  assert.equal(typeBirthDate("12/21/2008", "1/21/2008"), "12/21/2008");
});

test("paste and autofill", () => {
  assert.equal(typeBirthDate("2008-05-21"), "05/21/2008");
  assert.equal(typeBirthDate("05212008"), "05/21/2008");
  assert.equal(typeBirthDate("5/21/2008"), "05/21/2008");
  assert.equal(typeBirthDate("05212008", "****-**-21"), "05/21/2008");
  assert.equal(typeBirthDate("abc"), "");
});

test("saved dates are shown as MM/DD/YYYY and sent as YYYY-MM-DD", () => {
  assert.equal(showBirthDate("2008-05-21"), "05/21/2008");
  assert.equal(showBirthDate("05/21/2008"), "05/21/2008");
  assert.equal(showBirthDate("****-**-21"), "****-**-21");
  assert.equal(showBirthDate(null), "");
  assert.equal(saveBirthDate("05/21/2008"), "2008-05-21");
  assert.equal(saveBirthDate("****-**-21"), "****-**-21");
  assert.equal(saveBirthDate(""), "");
});

test("half-typed, impossible and future dates are refused", () => {
  const today = new Date(2026, 11, 16);
  assert.equal(typedBirthDateProblem("05/21/2008", today), null);
  assert.equal(typedBirthDateProblem("", today), null);
  assert.equal(typedBirthDateProblem("****-**-21", today), null);
  assert.match(typedBirthDateProblem("05/21/20", today) ?? "", /MM\/DD\/YYYY/);
  assert.match(typedBirthDateProblem("02/30/2008", today) ?? "", /MM\/DD\/YYYY/);
  assert.match(typedBirthDateProblem("21/05/2008", today) ?? "", /MM\/DD\/YYYY/);
  assert.match(typedBirthDateProblem("05/21/2030", today) ?? "", /future/);
});
