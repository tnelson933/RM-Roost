export const EVENT_STATE_REQUIRED = "Choose the event's state.";

/** A draft saved without a state holds "TBD" until the organizer picks one. */
export function hasEventState(state: unknown): boolean {
  return typeof state === "string" && state.trim() !== "" && state.trim().toUpperCase() !== "TBD";
}

/**
 * An event out of draft always has a state, whether it's found by address or by
 * GPS (its city may be blank: some tracks aren't in one). Checked when the state
 * is edited or a draft goes out, never on another change, so older events keep
 * running. Returns the message to show, or null.
 */
export function eventStateProblem(e: { sentState?: unknown; sentStatus?: unknown; storedState?: unknown; storedStatus?: unknown }): string | null {
  const status = e.sentStatus ?? e.storedStatus;
  // A draft can wait for its state, but one that's set can't be removed.
  if (status === "draft") return e.sentState !== undefined && !hasEventState(e.sentState) && hasEventState(e.storedState) ? EVENT_STATE_REQUIRED : null;
  const publishing = e.storedStatus === "draft";
  if (e.sentState === undefined && !publishing) return null;
  return hasEventState(e.sentState !== undefined ? e.sentState : e.storedState) ? null : EVENT_STATE_REQUIRED;
}
