// The registration close time to store when an event is saved. Shared by the
// website's server and the desktop's offline server so they can't drift apart.

const MINUTE_MS = 60_000;
const time = (v: string | Date | null | undefined) => (v ? new Date(v).getTime() : null);
// The edit form's picker works in whole minutes, so a stored time with seconds
// (recorded when registration was closed by hand) comes back cut to its minute.
const minute = (v: string | Date | null | undefined) => {
  const t = time(v);
  return t === null ? null : Math.floor(t / MINUTE_MS);
};

/**
 * Picking Registration Closed records the close time, so registration stays
 * closed on race day too (race day takes entries until the close time). Picking
 * Registration Open clears a close time that has passed. A Closes the organizer
 * changed in the same save wins over both; one sent back unchanged (the form
 * always sends it) counts as not sent. Undefined means there's nothing to save.
 */
export function registrationCloseToSave(
  save: {
    status?: unknown;
    previousStatus?: string | null;
    sentClose?: string | null;
    storedClose?: string | null;
    /** The open time as it will be after this save. */
    opens?: string | null;
  },
  now = new Date(),
): string | null | undefined {
  const { status, sentClose } = save;
  const storedClose = save.storedClose ?? null;
  if (sentClose !== undefined && minute(sentClose) !== minute(storedClose)) return sentClose;

  const closesAt = time(storedClose);
  if (status === "registration_closed" && (closesAt === null || closesAt > now.getTime())) {
    // Closed before it opened: Closes must stay after Opens, or the form couldn't be saved again.
    const opensAt = time(save.opens);
    return new Date(Math.max(now.getTime(), opensAt === null ? 0 : opensAt + MINUTE_MS)).toISOString();
  }
  // Only when Open was picked in this save: the form sends the current status
  // with every edit, and a typo fix must not reopen a window that just ended.
  if (status === "registration_open" && save.previousStatus !== "registration_open" && closesAt !== null && closesAt <= now.getTime()) {
    return null;
  }
  return sentClose === undefined ? undefined : storedClose;
}
