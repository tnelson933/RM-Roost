import test from "node:test";
import assert from "node:assert/strict";
import { timeOptions, withDay } from "./dateTimePicker";

test("a Closes day ends at 11:59 PM, whatever time was set before", () => {
  assert.equal(withDay("2027-05-01", "", true), "2027-05-01T23:59");
  assert.equal(withDay("2027-05-02", "08:00", true), "2027-05-02T23:59");
  assert.equal(withDay("", "23:59", true), "");
});

test("an Opens day keeps its time, 8:00 AM to start", () => {
  assert.equal(withDay("2027-05-01", "", false), "2027-05-01T08:00");
  assert.equal(withDay("2027-05-02", "17:30", false), "2027-05-02T17:30");
});

test("the time list offers 11:59 PM for Closes and always has the saved time", () => {
  assert.equal(timeOptions("", true).at(-1), "23:59");
  assert.equal(timeOptions("23:59", true).length, 97);
  assert.ok(!timeOptions("", false).includes("23:59"));
  assert.ok(timeOptions("10:07", false).includes("10:07"));
});
