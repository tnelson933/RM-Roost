import { Router } from "express";
import { db, riderAccountsTable, ridersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { raceGasSettings } from "../lib/raceGasCredits";
import { requireRiderAuth } from "../middleware/riderAuth";
import { canManageRider, managedRiderIds } from "../lib/riderAccess";
import { recordConsent, storeCreditsFor } from "../lib/storeCredit";
import { countStoreVisit, storeDestination, visitSource } from "../lib/storeVisits";
import { logger } from "../lib/logger";

/** Store credits for riders: what they've earned, their OK to share details, and counted links to the store. */
const router = Router();

async function riderAccount(req: any, res: any) {
  const id = req.session?.riderAccountId;
  const [account] = id ? await db.select().from(riderAccountsTable).where(eq(riderAccountsTable.id, id)) : [];
  if (!account) res.status(401).json({ error: "You're signed out. Sign in again, then try once more." });
  return account ?? null;
}

// Whether to offer the credit on the registration form, and how much it is.
router.get("/public/store-credit", async (_req, res) => {
  const { showToRiders, amount } = await raceGasSettings();
  return res.json({ enabled: showToRiders, amount: Number(amount) });
});

router.get("/public/store", (req, res) => {
  const source = visitSource(req.query.from);
  // Link previews and prefetches aren't visits.
  if (!/bot|crawl|spider|preview/i.test(req.get("user-agent") ?? "") && req.get("sec-purpose") == null) {
    void countStoreVisit(source).catch((err) => logger.warn({ err: err?.message }, "store visit not counted"));
  }
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "origin");
  return res.redirect(302, storeDestination(req.query.to, source));
});

router.get("/rider/store-credits", requireRiderAuth, async (req, res) => {
  const account = await riderAccount(req, res);
  if (!account) return;
  return res.json(await storeCreditsFor(await managedRiderIds(account)));
});

router.put("/rider/store-credits/:riderId/consent", requireRiderAuth, async (req, res) => {
  const account = await riderAccount(req, res);
  if (!account) return;
  const { choice, asGuardian } = req.body ?? {};
  if (choice !== "yes" && choice !== "no") return res.status(400).json({ error: "Choose yes or no." });
  const [rider] = await db.select().from(ridersTable).where(eq(ridersTable.id, Number(req.params.riderId) || 0));
  if (!rider || !(await canManageRider(account, rider))) return res.status(403).json({ error: "This rider profile isn't on your account. Sign in with the account that owns it, or ask the owner to add you as a manager." });
  if (choice === "yes" && !(await raceGasSettings()).showToRiders) return res.status(409).json({ error: "Store credits aren't available right now." });
  const problem = await recordConsent(rider, choice, { asGuardian: asGuardian === true, source: "profile", riderAccountId: account.id });
  if (problem) return res.status(409).json({ error: problem });
  return res.json(await storeCreditsFor(await managedRiderIds(account)));
});

export default router;
