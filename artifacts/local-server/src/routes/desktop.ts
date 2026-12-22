import { saveAdminDeviceToken } from "../lib/admin-cloud";
import { Router } from "express";
import { timingSafeEqual } from "crypto";
import bcrypt from "bcryptjs";
import { setRuntimeCloudCredentials } from "../lib/cloud-session";
import { getDb } from "../db";

const router = Router();

/**
 * POST /api/desktop/cloud-credentials
 *
 * Called only by the Electron main process (never the renderer) to hand over
 * the signed-in organizer's cloud account, which the cloud pass-through uses.
 * Body: { email, password, cloudUrl } to sign in, or { clear: true } to sign out.
 * Requires the per-launch DESKTOP_CONTROL_TOKEN the desktop passed when it
 * started this server, and rejects anything a web page could send.
 */
const DESKTOP_CONTROL_TOKEN = process.env.DESKTOP_CONTROL_TOKEN ?? "";

function controlTokenMatches(given: unknown): boolean {
  if (!DESKTOP_CONTROL_TOKEN || typeof given !== "string") return false;
  const a = Buffer.from(given);
  const b = Buffer.from(DESKTOP_CONTROL_TOKEN);
  return a.length === b.length && timingSafeEqual(a, b);
}

router.post("/desktop/cloud-credentials", (req, res) => {
  if (req.headers.origin !== undefined || !req.is("application/json")) {
    return res.status(403).json({ error: "Forbidden" });
  }
  if (!controlTokenMatches(req.headers["x-rm-desktop-control"])) {
    return res.status(403).json({ error: "Forbidden" });
  }
  const { email, password, cloudUrl, clear } = (req.body ?? {}) as Record<string, unknown>;
  if (clear === true) {
    setRuntimeCloudCredentials(null);
    return res.json({ ok: true });
  }
  if (typeof email !== "string" || !email || typeof password !== "string" || !password) {
    return res.status(400).json({ error: "email and password are required" });
  }
  let url: string | undefined;
  if (typeof cloudUrl === "string" && cloudUrl) {
    try {
      const parsed = new URL(cloudUrl);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("bad protocol");
      url = parsed.origin;
    } catch {
      return res.status(400).json({ error: "cloudUrl must be an http(s) URL" });
    }
  }
  setRuntimeCloudCredentials({ email, password, cloudUrl: url });
  return res.json({ ok: true });
});

/**
 * POST /api/desktop/admin-account
 *
 * Called only by the Electron main process after rmroost.com accepted a super
 * admin's email and password. Super admins have no club, so nothing syncs for
 * them: this keeps a local sign-in on this computer. Their pages come live from
 * rmroost.com (lib/admin-cloud.ts); offline, only the Tag Programmer works. Body: { id, email, name, password, deviceToken? }. The row has club 0, so
 * no club's pages or data show for it. An organizer or staff account with the
 * same email is never turned into an admin.
 */
router.post("/desktop/admin-account", async (req, res) => {
  if (req.headers.origin !== undefined || !req.is("application/json")) {
    return res.status(403).json({ error: "Forbidden" });
  }
  if (!controlTokenMatches(req.headers["x-rm-desktop-control"])) {
    return res.status(403).json({ error: "Forbidden" });
  }
  const { id, email, name, password, deviceToken } = (req.body ?? {}) as Record<string, unknown>;
  const cloudId = Number(id);
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!Number.isInteger(cloudId) || cloudId <= 0 || !normalizedEmail || typeof password !== "string" || !password) {
    return res.status(400).json({ error: "id, email and password are required" });
  }

  const db = getDb();
  const byEmail = db.prepare("SELECT id, role FROM users WHERE lower(email) = ?").get(normalizedEmail) as
    | { id: number; role: string }
    | undefined;
  if (byEmail && byEmail.role !== "super_admin") {
    return res.status(409).json({ error: "This email already belongs to a club account on this computer." });
  }
  const byId = db.prepare("SELECT email, role FROM users WHERE id = ?").get(cloudId) as
    | { email: string; role: string }
    | undefined;
  if (byId && (byId.role !== "super_admin" || byId.email.toLowerCase() !== normalizedEmail) && !byEmail) {
    return res.status(409).json({ error: "Another account already uses this ID on this computer." });
  }

  const hash = await bcrypt.hash(password, 10);
  const displayName = typeof name === "string" ? name.trim() : "";
  if (byEmail) {
    db.prepare("UPDATE users SET password_hash = ?, name = ?, club_id = 0, role = 'super_admin' WHERE id = ?")
      .run(hash, displayName, byEmail.id);
  } else {
    db.prepare(
      "INSERT INTO users (id, club_id, email, password_hash, role, name, tour_completed) VALUES (?, 0, ?, ?, 'super_admin', ?, 1)",
    ).run(cloudId, normalizedEmail, hash, displayName);
  }
  saveAdminDeviceToken(byEmail?.id ?? cloudId, deviceToken);
  return res.json({ ok: true });
});

export default router;
