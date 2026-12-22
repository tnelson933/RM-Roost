/**
 * Plain-language messages for the desktop's sign-in to the RM Roost cloud.
 * The login screen shows these word for word, so never return status codes
 * with raw response bodies, JSON or stack text.
 */

export const CLOUD_UNREACHABLE_MESSAGE =
  "Can't reach RM Roost from this computer. Check that you're connected to the internet. " +
  "On a work or school network, rmroost.com may be blocked: try your phone's hotspot, " +
  "or ask your IT team to allow rmroost.com.";

export const CLUB_INACTIVE_MESSAGE =
  "Your club membership has been deactivated. Please call Rocky Mountain ATV/MC to reactivate your membership.";

/** Message for a failed POST /api/auth/login, from its status and raw body text. */
export function cloudLoginErrorMessage(status: number, bodyText: string): string {
  const body = parseJsonObject(bodyText);

  const error = typeof body?.error === "string" ? body.error.trim() : "";
  const message = typeof body?.message === "string" ? body.message.trim() : "";

  if (error === "CLUB_INACTIVE") return message || CLUB_INACTIVE_MESSAGE;
  if (status >= 500) {
    return `RM Roost's server had a problem (error ${status}). Wait a minute and try again. ` +
      "If it keeps happening, contact Rocky Mountain ATV/MC support and mention this error code.";
  }
  // The server's own text is already written for people (e.g. wrong password,
  // too many tries). Codes like CLUB_INACTIVE are handled above; anything else
  // that looks like a code rather than a sentence falls through.
  if (error && /\s/.test(error)) return error;
  if (message && /\s/.test(message)) return message;
  if (status === 401) {
    return "That email and password don't match an organizer account. Check the spelling and that Caps Lock is off, " +
      "or use \"Forgot your password?\" below.";
  }
  if (status === 429) return "Too many sign-in tries in a short time. Wait a few minutes, then try again.";
  return `Sign-in didn't work (error ${status}). Check your email and password and try again.`;
}

function parseJsonObject(text: string): { error?: unknown; message?: unknown; code?: unknown } | null {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === "object" ? (parsed as { error?: unknown; message?: unknown; code?: unknown }) : null;
  } catch {
    return null; // not JSON (an HTML error page from a proxy, or empty)
  }
}

/** Message for a sign-in that threw before any response (offline, DNS, blocked, bad URL). */
export function cloudLoginExceptionMessage(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err ?? "");
  if (err instanceof TypeError || /fetch failed|failed to fetch|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ECONNRESET|EAI_AGAIN|network/i.test(text)) {
    return CLOUD_UNREACHABLE_MESSAGE;
  }
  return "Sign-in didn't finish. Check your internet connection and try again.";
}

/** The password was right, but the website wants the code it emailed to this super admin. */
export function needsSignInCode(status: number, bodyText: string): boolean {
  return status === 401 && parseJsonObject(bodyText)?.code === "SIGN_IN_CODE_REQUIRED";
}
