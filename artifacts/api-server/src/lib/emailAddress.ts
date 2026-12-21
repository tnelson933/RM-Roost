/**
 * Whether text is a usable email address: something@domain.tld, no spaces or
 * characters that can't appear in one. Used before an account is made for an
 * address, so an invite isn't sent to "not-an-email" (QA report WEB-STAFF-X01).
 */
const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i;

export function isEmailAddress(value: unknown): boolean {
  return typeof value === "string" && value.length <= 254 && EMAIL_RE.test(value.trim());
}

export const INVALID_EMAIL_MESSAGE = "Enter a valid email address, like name@example.com.";
