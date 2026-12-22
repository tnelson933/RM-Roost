/**
 * Two-step sign-in for super admins (owner, 2026-12-22). After the right password,
 * they type a 6-digit code emailed to them. A trusted computer skips the code for
 * 30 days; a new password ends every computer's trust.
 *
 * Off unless ADMIN_TWO_STEP=1. Turn it on only once desktop apps that can ask for
 * the code are out: older ones just say the sign-in failed. Removing the variable is
 * the way back in if email stops working.
 */
import crypto from "node:crypto";
import type { Request, Response } from "express";
import { db, adminSignInCodesTable, adminTrustedDevicesTable } from "@workspace/db";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { storedSecret } from "./accountSecurity";
import { getAppUrl } from "./appUrl";
import { sendAdminSignInCodeEmail } from "./email";
import { CODE_TTL_MS, MAX_CODE_ATTEMPTS, SendLimiter, checkCode, generateCode, hashCode, normalizeCode, waitText } from "./emailVerification";

export const SIGN_IN_CODE_REQUIRED = "SIGN_IN_CODE_REQUIRED";
export const DEVICE_COOKIE = "rm_admin_device";
const TRUST_MS = 30 * 24 * 60 * 60_000;

/** Codes: 1 a minute and 5 an hour per account. */
export const adminCodeSends = new SendLimiter([{ max: 1, windowMs: 60_000 }, { max: 5, windowMs: 60 * 60_000 }]);
setInterval(() => adminCodeSends.prune(), 10 * 60_000).unref();

export function adminTwoStepOn(): boolean {
  return process.env.ADMIN_TWO_STEP === "1";
}

export type TwoStepInput = {
  signInCode?: unknown;
  resendCode?: unknown;
  trustDevice?: unknown;
  /** The desktop app keeps the token itself; browsers get it as a cookie no page can read. */
  deviceToken?: unknown;
  desktop?: unknown;
};

/** deviceToken is set only for the desktop app. */
export type TwoStepResult = { ok: true; deviceToken?: string } | { ok: false; error: string };

function cookieValue(req: Request, name: string): string | null {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return null;
}

async function isTrusted(userId: number, token: unknown): Promise<boolean> {
  if (typeof token !== "string" || !token) return false;
  const [row] = await db.select({ userId: adminTrustedDevicesTable.userId }).from(adminTrustedDevicesTable).where(and(
    eq(adminTrustedDevicesTable.tokenHash, storedSecret(token)),
    eq(adminTrustedDevicesTable.userId, userId),
    gt(adminTrustedDevicesTable.expiresAt, new Date()),
  ));
  return !!row;
}

async function trustThisDevice(userId: number): Promise<string> {
  const token = crypto.randomBytes(32).toString("hex");
  await db.delete(adminTrustedDevicesTable).where(lt(adminTrustedDevicesTable.expiresAt, new Date()));
  await db.insert(adminTrustedDevicesTable).values({ tokenHash: storedSecret(token), userId, expiresAt: new Date(Date.now() + TRUST_MS) });
  return token;
}

/** Every computer asks for a code again (the password changed). */
export async function forgetTrustedDevices(userId: number): Promise<void> {
  await db.delete(adminTrustedDevicesTable).where(eq(adminTrustedDevicesTable.userId, userId));
  await db.delete(adminSignInCodesTable).where(eq(adminSignInCodesTable.userId, userId));
}

/** Emails a code unless one was just sent. Says what to do next either way. */
async function sendCode(user: { id: number; email: string }, asked: boolean): Promise<string> {
  const [pending] = await db.select().from(adminSignInCodesTable).where(eq(adminSignInCodesTable.userId, user.id));
  const usable = !!pending && pending.expiresAt > new Date() && pending.attempts < MAX_CODE_ATTEMPTS;
  const wait = adminCodeSends.take(String(user.id));
  if (wait > 0) {
    return usable && !asked
      ? "Enter the 6-digit code we emailed you."
      : `A code was sent recently. ${waitText(wait)} before asking for another${usable ? ", or use the latest one in your email" : ""}.`;
  }
  const code = generateCode();
  const next = { codeHash: hashCode(user.id, code), expiresAt: new Date(Date.now() + CODE_TTL_MS), attempts: 0 };
  await db.insert(adminSignInCodesTable).values({ userId: user.id, ...next })
    .onConflictDoUpdate({ target: adminSignInCodesTable.userId, set: next });
  const sent = await sendAdminSignInCodeEmail({ to: user.email, code, appUrl: getAppUrl() });
  return sent.ok
    ? "We emailed you a 6-digit code. Enter it to finish signing in."
    : "We couldn't send your sign-in code. Wait a minute, then choose Send a new code.";
}

/** Call only after the password was right. */
export async function checkAdminTwoStep(
  req: Request,
  res: Response,
  user: { id: number; email: string },
  input: TwoStepInput,
): Promise<TwoStepResult> {
  const desktop = input.desktop === true;
  if (await isTrusted(user.id, desktop ? input.deviceToken : cookieValue(req, DEVICE_COOKIE))) return { ok: true };

  if (input.resendCode === true || input.signInCode === undefined || input.signInCode === "") {
    return { ok: false, error: await sendCode(user, input.resendCode === true) };
  }
  const code = normalizeCode(input.signInCode);
  if (!code) return { ok: false, error: "Enter the 6 digits from the email." };

  // Count the try before checking it, so guesses sent together can't pass the limit.
  const [pending] = await db.update(adminSignInCodesTable)
    .set({ attempts: sql`${adminSignInCodesTable.attempts} + 1` })
    .where(eq(adminSignInCodesTable.userId, user.id))
    .returning();
  const result = checkCode(
    { accountId: user.id, codeHash: pending?.codeHash ?? null, expiresAt: pending?.expiresAt ?? null, attempts: pending?.attempts ?? 0 },
    code,
  );
  if (!result.ok) {
    if (result.reason === "wrong") {
      return { ok: false, error: `That code isn't right. Check the latest email from RM Roost and try again (${result.attemptsLeft} ${result.attemptsLeft === 1 ? "try" : "tries"} left).` };
    }
    const why = result.reason === "locked" ? "Too many wrong codes." : "That code has expired.";
    return { ok: false, error: `${why} Choose Send a new code.` };
  }
  // Each code signs in once, even if it's sent twice at the same moment.
  const [spent] = await db.delete(adminSignInCodesTable)
    .where(and(eq(adminSignInCodesTable.userId, user.id), eq(adminSignInCodesTable.codeHash, pending!.codeHash)))
    .returning({ userId: adminSignInCodesTable.userId });
  if (!spent) return { ok: false, error: "That code was already used. Choose Send a new code." };

  if (desktop) return { ok: true, deviceToken: await trustThisDevice(user.id) };
  if (input.trustDevice === true) {
    res.cookie(DEVICE_COOKIE, await trustThisDevice(user.id), {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: TRUST_MS, path: "/api/auth",
    });
  }
  return { ok: true };
}
