import { ageOn } from "@workspace/race-day-engine/waiver-signer";
import { checkBirthDate } from "./validateInput";

/** Under this age a parent or guardian has the account (privacy policy, "Children's Privacy"). */
export const MIN_ACCOUNT_AGE = 13;

/** The app and the website stop asking again for this visit when they see this code. */
export const UNDER_AGE_CODE = "UNDER_AGE";

/**
 * Why this person can't create a rider account, or null. The birth date is only
 * checked, never saved. A missing one is refused, so an app version from before
 * the question (or a direct call) can't skip the check.
 */
export function signupAgeProblem(birthDate: unknown, todayYmd: string): { error: string; code?: string } | null {
  const text = typeof birthDate === "string" ? birthDate.trim() : "";
  if (!text) {
    return { error: "Enter your date of birth. If you don't see where to enter it, update the RM Roost app or create your account at rmroost.com." };
  }
  const age = checkBirthDate(text) ? null : ageOn(text, todayYmd);
  if (age == null) return { error: "Enter your date of birth as month, day and year, like 04/30/1990." };
  if (age < MIN_ACCOUNT_AGE) {
    return { error: "We can't create an account for you. Ask a parent or guardian to create one and add you as a rider.", code: UNDER_AGE_CODE };
  }
  return null;
}
