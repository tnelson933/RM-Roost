import type { Request, RequestHandler } from "express";
import { getDb } from "../db";
import { cloudBaseUrl } from "./cloud-session";
import { forwardToCloud, OFFLINE_ERROR, relayResponse, sendJsonError } from "./cloud-proxy";

/**
 * A super admin on the desktop works on rmroost.com live, as on the website:
 * they have no club, so there is nothing to sync or run offline (owner,
 * 2026-12-21). Their /api requests are answered by the cloud under their own
 * cloud session, including while they mirror an organizer.
 *
 * This is separate from lib/cloud-session.ts, which holds the club account
 * that syncs on this computer: an admin's requests never act as that account,
 * and never read or change the local club data.
 *
 * Cloud cookies are kept in memory only, by local session id. They are sent
 * only to the server that issued them and never reach the browser. After a
 * restart the admin signs in again.
 */
type AdminCloudSession = { cookie: string; baseUrl: string; lastMe: Record<string, unknown> | null };

const sessions = new Map<string, AdminCloudSession>();

export const ADMIN_SIGN_IN_AGAIN =
  "You signed in without internet, so only the Tag Programmer works. Connect to the internet, log out, then sign in again.";

/** The cloud's answer when it wants the emailed code (api-server lib/adminTwoStep). */
export const SIGN_IN_CODE_REQUIRED = "SIGN_IN_CODE_REQUIRED";

const CONNECT_TIMEOUT_MS = 20_000;

/** Answered on this computer even for a super admin. Everything else goes to the cloud. */
function staysLocal(path: string): boolean {
  return path.startsWith("/desktop/") || path === "/healthz" || path === "/health" || path === "/status" ||
    path === "/auth/login" || path === "/auth/logout";
}

/** True for requests made on this computer, not from another device on the network. */
export function isFromThisComputer(req: Request): boolean {
  const address = req.socket.remoteAddress ?? "";
  return address === "::1" || address.startsWith("127.") || address.startsWith("::ffff:127.");
}

function sessionCookieFrom(res: globalThis.Response): string | null {
  const cookie = res.headers.getSetCookie().map((c) => c.split(";")[0].trim()).filter(Boolean).join("; ");
  return cookie || null;
}

/**
 * What lets this computer skip the emailed sign-in code for 30 days. Useless
 * without the password. The cloud forgets it when the password changes.
 */
export function saveAdminDeviceToken(userId: number, token: unknown): void {
  if (typeof token !== "string" || !token) return;
  getDb().prepare("INSERT INTO desktop_admin_devices (user_id, token) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET token = excluded.token").run(userId, token);
}

function adminDeviceToken(userId: number): string | undefined {
  const row = getDb().prepare("SELECT token FROM desktop_admin_devices WHERE user_id = ?").get(userId) as { token?: string } | undefined;
  return row?.token;
}

/**
 * Signs in to the cloud as the admin. "code_required" means it wants the code it
 * emailed (error says so in plain words). "rejected" means the cloud answered and
 * refused the password; "unreachable" means it couldn't be asked.
 */
export async function signInAdminToCloud(
  email: string,
  password: string,
  rememberMe: boolean,
  step: { userId: number; signInCode?: unknown; resendCode?: unknown },
): Promise<{ result: "ok"; session: AdminCloudSession } | { result: "code_required"; error: string } | { result: "rejected" | "unreachable" }> {
  const baseUrl = cloudBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email, password, rememberMe,
        desktop: true, deviceToken: adminDeviceToken(step.userId), signInCode: step.signInCode, resendCode: step.resendCode,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    // To the end: the website has saved the session only once its reply finishes.
    const text = await res.text();
    let reply: { code?: unknown; error?: unknown; deviceToken?: unknown } = {};
    try { reply = JSON.parse(text) ?? {}; } catch { /* not JSON: judged by its status */ }
    if (res.status === 401 && reply.code === SIGN_IN_CODE_REQUIRED) {
      return { result: "code_required", error: typeof reply.error === "string" ? reply.error : "Enter the 6-digit code we emailed you." };
    }
    if (res.status === 401 || res.status === 403) return { result: "rejected" };
    if (res.ok) saveAdminDeviceToken(step.userId, reply.deviceToken);
    const cookie = res.ok ? sessionCookieFrom(res) : null;
    return cookie ? { result: "ok", session: { cookie, baseUrl, lastMe: null } } : { result: "unreachable" };
  } catch {
    return { result: "unreachable" };
  }
}

export function keepAdminCloudSession(sessionId: string, session: AdminCloudSession): void {
  sessions.set(sessionId, session);
}

/** Forgets the admin's cloud session and signs it out there too. */
export function endAdminCloudSession(sessionId: string): void {
  const session = sessions.get(sessionId);
  if (!session) return;
  sessions.delete(sessionId);
  fetch(`${session.baseUrl}/api/auth/logout`, {
    method: "POST",
    headers: { Cookie: session.cookie },
    signal: AbortSignal.timeout(10_000),
  }).then((res) => res.body?.cancel(), () => {});
}

export const adminCloudPassThrough: RequestHandler = async (req, res, next) => {
  const local = req.session as unknown as { userId?: number; desktopAdmin?: boolean } | undefined;
  if (!local?.userId || !local.desktopAdmin || staysLocal(req.path)) {
    next();
    return;
  }

  const asksWhoIAm = req.method === "GET" && req.path === "/auth/me";
  const session = sessions.get(req.sessionID);
  if (!session) {
    // Signed in offline: the local sign-in answers who they are, nothing else.
    if (asksWhoIAm) next();
    else sendJsonError(res, 503, ADMIN_SIGN_IN_AGAIN);
    return;
  }

  const controller = new AbortController();
  const connectTimer = setTimeout(() => controller.abort(), CONNECT_TIMEOUT_MS);
  res.on("close", () => controller.abort());
  try {
    const upstream = await forwardToCloud(req, session.baseUrl, { Cookie: session.cookie }, controller.signal);
    // The cloud may replace the session (e.g. after a password change).
    const replaced = sessionCookieFrom(upstream);
    if (replaced) session.cookie = replaced;

    if (asksWhoIAm && upstream.ok) {
      const me = (await upstream.json()) as Record<string, unknown>;
      clearTimeout(connectTimer);
      // Tells the pages they show live rmroost.com data, not this computer's copy.
      session.lastMe = { ...me, liveCloud: true };
      res.setHeader("Cache-Control", "no-store");
      res.json(session.lastMe);
      return;
    }
    clearTimeout(connectTimer);
    relayResponse(req, res, upstream);
  } catch (err) {
    clearTimeout(connectTimer);
    if (res.writableEnded || res.destroyed) return;
    // A dropped connection shouldn't sign them out or change whose pages they see.
    if (asksWhoIAm && session.lastMe) {
      res.json(session.lastMe);
      return;
    }
    console.warn(`[admin-cloud] ${req.method} ${req.path} failed: ${err instanceof Error ? err.message : err}`);
    sendJsonError(res, 503, OFFLINE_ERROR);
  }
};
