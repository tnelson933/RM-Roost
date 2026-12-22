/**
 * Time checks: several people enter arrivals at once (a helper at a far check, the
 * timing laptop), so the newest entry wins, not the last computer to sync.
 */

/**
 * When something was entered on a desktop, by the website's clock. `sentAt` is the
 * desktop's clock as it sent this: the difference corrects a laptop set to the wrong
 * time. Small differences are only the trip over the network. Never in the future.
 */
export function enteredAt(changedAt: Date, sentAt: Date | null, now: number): Date {
  const off = sentAt ? now - sentAt.getTime() : 0;
  return new Date(Math.min(changedAt.getTime() + (Math.abs(off) < 5_000 ? 0 : off), now));
}
