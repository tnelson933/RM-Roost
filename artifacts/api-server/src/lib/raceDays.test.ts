import test from "node:test";
import assert from "node:assert/strict";
import { isLive, isOver, raceDays } from "./raceDays";

const utah = (date: string, endDate: string | null = null) => ({ date, endDate, state: "UT" });
const at = (iso: string) => new Date(iso);

test("a one-day race is live on its day, on the track's clock", () => {
  const days = raceDays(utah("2026-12-28"), false);
  assert.equal(days.from.toISOString(), "2026-12-28T07:00:00.000Z");
  assert.equal(days.through.toISOString(), "2026-12-29T07:00:00.000Z");
  assert.equal(isLive(days, at("2026-12-28T06:59:00Z")), false);
  assert.equal(isLive(days, at("2026-12-28T07:00:00Z")), true);
  assert.equal(isLive(days, at("2026-12-29T06:59:00Z")), true, "evening race, already tomorrow in UTC");
  assert.equal(isLive(days, at("2026-12-29T07:00:00Z")), false);
  assert.equal(isOver(days, at("2026-12-29T07:00:00Z")), true);
});

test("a race over several days stays live to the end of its last day", () => {
  const days = raceDays(utah("2026-12-26", "2026-12-28"), false);
  assert.equal(isLive(days, at("2026-12-28T20:00:00Z")), true);
  assert.equal(isOver(days, at("2026-12-29T07:00:00Z")), true);
});

test("an event nobody closed doesn't keep the reader", () => {
  assert.equal(isOver(raceDays(utah("2026-12-20"), true, at("2026-12-28T18:00:00Z")), at("2026-12-28T18:00:00Z")), true);
});

test("a moto running past midnight isn't cut off", () => {
  const now = at("2026-12-29T07:30:00Z");
  assert.equal(isLive(raceDays(utah("2026-12-28"), true, now), now), true);
  assert.equal(isLive(raceDays(utah("2026-12-28"), false, now), now), false);
});
