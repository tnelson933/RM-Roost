import { useState } from "react";

/** Sent by the server when someone is too young for their own account. */
export const UNDER_AGE_CODE = "UNDER_AGE";

// Kept until the app is closed, so a refused rider can't just type another date.
let refusedMessage: string | null = null;

/** The sign-up refusal for this visit, and how to record one from a failed sign-up. */
export function useSignupRefusal() {
  const [refused, setRefused] = useState(refusedMessage);
  return {
    refused,
    noteRefusal(e: unknown) {
      if ((e as { code?: string } | null)?.code !== UNDER_AGE_CODE) return;
      refusedMessage = (e as Error).message;
      setRefused(refusedMessage);
    },
  };
}
