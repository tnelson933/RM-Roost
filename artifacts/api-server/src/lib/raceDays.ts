import { eventTimeZone } from "@workspace/api-zod";
import { endOfDayAt } from "./finalizeReminder";

/**
 * When a handheld works a race: from the start of the event's first day to the end
 * of its last, on the track's clock (owner, 2026-12-28). After that the reader is
 * free for the next event, whether or not anyone closed this one.
 */
export type RaceDays = { from: Date; through: Date };

const DAY_MS = 86_400_000;
/** A race still running at midnight isn't cut off; checked again every minute. */
const STILL_RUNNING_MS = 2 * 60 * 60_000;

export function raceDays(event: { date: string; endDate: string | null } & Parameters<typeof eventTimeZone>[0], motoRunning: boolean, now = new Date()): RaceDays {
  const zone = eventTimeZone(event);
  const first = event.date.slice(0, 10);
  const last = event.endDate && event.endDate.slice(0, 10) > first ? event.endDate.slice(0, 10) : first;
  const dayBefore = new Date(Date.parse(`${first}T12:00:00Z`) - DAY_MS).toISOString().slice(0, 10);
  const from = endOfDayAt(dayBefore, zone), through = endOfDayAt(last, zone);
  const stillRunning = motoRunning && now > through && now.getTime() - through.getTime() < DAY_MS / 2;
  return { from, through: stillRunning ? new Date(now.getTime() + STILL_RUNNING_MS) : through };
}

export const isOver = (days: RaceDays, now = new Date()) => now >= days.through;
export const isLive = (days: RaceDays, now = new Date()) => now >= days.from && now < days.through;
