/**
 * Was a crossing refused on purpose, or did saving it fail?
 *
 * Refusals (moto finished, unknown tag on an enduro test, before the start) are
 * final: 409, the reader's app moves on. Anything else (database busy or down,
 * disk full, a bug) must be 503 so the app keeps the read and sends it again.
 * Answering those with 409 lost laps without a word (found 2026-12-22).
 */
const DELIBERATE = new Set(["Error", "EnduroCrossingRejected", "RiderMotoFinishedError"]);

export function isDeliberateRefusal(err: unknown): boolean {
  return err instanceof Error && !("code" in err) && DELIBERATE.has(err.constructor?.name ?? "");
}

export function ingestErrorStatus(err: unknown): 409 | 503 {
  return isDeliberateRefusal(err) ? 409 : 503;
}

export const SAVE_FAILED = "Couldn't save that read. It will be sent again.";
