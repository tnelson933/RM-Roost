/** The last minute of a day: when registration closes on the day the organizer picks. */
export const END_OF_DAY = "23:59";

const QUARTER_HOURS = Array.from({ length: 96 }, (_, i) =>
  `${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`);

/** Times to choose from: every 15 minutes, 11:59 PM when days end there, and the current time if it's neither. */
export function timeOptions(current: string, endOfDay: boolean): string[] {
  const extra = [current, endOfDay ? END_OF_DAY : ""].filter(t => t && !QUARTER_HOURS.includes(t));
  return [...new Set([...QUARTER_HOURS, ...extra])].sort();
}

/** The picker's value after a day is picked. With endOfDay, that's always 11:59 PM on the day. */
export function withDay(day: string, currentTime: string, endOfDay: boolean): string {
  return day ? `${day}T${endOfDay ? END_OF_DAY : currentTime || "08:00"}` : "";
}
