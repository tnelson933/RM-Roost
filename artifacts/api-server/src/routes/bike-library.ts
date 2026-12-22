import { Router } from "express";
import { db, bikeLibraryTable, bikeRequestsTable, riderBikesTable, ridersTable, usersTable, type BikeLibraryRow } from "@workspace/db";
import { and, asc, count, eq, inArray } from "drizzle-orm";
import { makeKey, modelKey } from "@workspace/pricing/bikeLibrary";
import { overlappingBike, parseBikeInput } from "../lib/bikeLibrary";
import { requireRiderAuth } from "../middleware/riderAuth";

/**
 * The bike library: riders pick year, make and model from it (website and rider
 * app); super admins manage it and answer "My bike isn't listed" requests on the
 * website (/admin/bikes). Migration 0065.
 */
const router = Router();

/** The whole list (about 40 KB): the pickers narrow it by year and make on the device. */
router.get("/rider/bike-library", requireRiderAuth, async (_req, res) => {
  const bikes = await db.select({
    category: bikeLibraryTable.category, make: bikeLibraryTable.make, model: bikeLibraryTable.model,
    yearStart: bikeLibraryTable.yearStart, yearEnd: bikeLibraryTable.yearEnd,
  }).from(bikeLibraryTable).orderBy(asc(bikeLibraryTable.make), asc(bikeLibraryTable.model));
  return res.json({ bikes });
});

// ── Super admins ────────────────────────────────────────────────────────────

async function requireSuperAdmin(req: any, res: any): Promise<number | null> {
  const userId = req.session?.userId;
  if (!userId) { res.status(401).json({ error: "You're signed out. Sign in again, then try once more." }); return null; }
  const [user] = await db.select({ role: usersTable.role }).from(usersTable).where(eq(usersTable.id, userId));
  if (user?.role !== "super_admin") { res.status(403).json({ error: "Only RM Roost admins can manage the bike library." }); return null; }
  return userId;
}

const out = (b: BikeLibraryRow) => ({
  id: b.id, category: b.category, make: b.make, model: b.model, racingClass: b.racingClass, cc: b.cc, stroke: b.stroke,
  yearStart: b.yearStart, yearEnd: b.yearEnd,
});
const years = (b: { yearStart: number; yearEnd: number | null }) => b.yearEnd == null ? `${b.yearStart} to now` : b.yearEnd === b.yearStart ? `${b.yearStart}` : `${b.yearStart} to ${b.yearEnd}`;
const NOT_FOUND = "This bike couldn't be found. It may have been removed. Refresh the page.";
const isDuplicate = (err: any) => (err?.code ?? err?.cause?.code) === "23505";

function requestIdsFrom(v: unknown): number[] {
  return Array.isArray(v) ? [...new Set(v.map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 500) : [];
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Mark requests added, and give the riders who typed the bike its library name. Returns how many were still waiting. */
async function markAdded(tx: Tx, ids: number[], bike: BikeLibraryRow, userId: number): Promise<number> {
  if (ids.length === 0) return 0;
  const requests = await tx.update(bikeRequestsTable)
    .set({ status: "added", resolvedBy: userId, resolvedAt: new Date() })
    .where(and(inArray(bikeRequestsTable.id, ids), eq(bikeRequestsTable.status, "pending"))).returning();
  for (const r of requests) {
    if (r.year < bike.yearStart || (bike.yearEnd != null && r.year > bike.yearEnd)) continue;
    const names = { bikeManufacturer: bike.make, bikeModel: bike.model };
    // Every bike this rider saved that way (garage or profile), however they wrote it; one they changed since stays.
    const typed = (b: { bikeYear: string | null; bikeManufacturer: string | null; bikeModel: string | null }) =>
      b.bikeYear === String(r.year) && makeKey(b.bikeManufacturer) === makeKey(r.make) && modelKey(b.bikeModel) === modelKey(r.model);
    const garage = (await tx.select().from(riderBikesTable).where(eq(riderBikesTable.riderId, r.riderId))).filter(typed).map(b => b.id);
    if (garage.length) await tx.update(riderBikesTable).set(names).where(inArray(riderBikesTable.id, garage));
    const [rider] = await tx.select().from(ridersTable).where(eq(ridersTable.id, r.riderId));
    if (rider && typed(rider)) await tx.update(ridersTable).set(names).where(eq(ridersTable.id, r.riderId));
  }
  return requests.length;
}

/** The library, and the requests waiting (oldest first). */
router.get("/admin/bikes", async (req, res) => {
  if (await requireSuperAdmin(req, res) == null) return;
  const bikes = await db.select().from(bikeLibraryTable).orderBy(asc(bikeLibraryTable.make), asc(bikeLibraryTable.model), asc(bikeLibraryTable.yearStart));
  const requests = await db.select({
    id: bikeRequestsTable.id, year: bikeRequestsTable.year, make: bikeRequestsTable.make, model: bikeRequestsTable.model,
    createdAt: bikeRequestsTable.createdAt, riderId: bikeRequestsTable.riderId, firstName: ridersTable.firstName, lastName: ridersTable.lastName,
  }).from(bikeRequestsTable).innerJoin(ridersTable, eq(ridersTable.id, bikeRequestsTable.riderId))
    .where(eq(bikeRequestsTable.status, "pending")).orderBy(asc(bikeRequestsTable.createdAt), asc(bikeRequestsTable.id));
  return res.json({
    bikes: bikes.map(out),
    requests: requests.map(({ firstName, lastName, createdAt, ...r }) => ({ ...r, riderName: `${firstName} ${lastName}`.trim(), createdAt: createdAt.toISOString() })),
  });
});

/** Requests waiting (sidebar badge). */
router.get("/admin/bikes/request-count", async (req, res) => {
  if (await requireSuperAdmin(req, res) == null) return;
  const [{ n }] = await db.select({ n: count() }).from(bikeRequestsTable).where(eq(bikeRequestsTable.status, "pending"));
  return res.json({ count: Number(n) });
});

/** Add a bike; `requestIds` are the riders' requests it answers. */
router.post("/admin/bikes", async (req, res) => {
  const userId = await requireSuperAdmin(req, res);
  if (userId == null) return;
  const listed = await db.select().from(bikeLibraryTable);
  const input = parseBikeInput(req.body, listed.map(b => b.make));
  if ("error" in input) return res.status(400).json({ error: input.error });
  const dup = overlappingBike(listed, input);
  if (dup) return res.status(409).json({ error: `${dup.make} ${dup.model} is already listed for ${years(dup)}. Edit that bike's years instead.` });
  try {
    const result = await db.transaction(async (tx) => {
      const [bike] = await tx.insert(bikeLibraryTable).values({ ...input, updatedBy: userId, updatedAt: new Date() }).returning();
      return { bike, answered: await markAdded(tx, requestIdsFrom(req.body?.requestIds), bike, userId) };
    });
    return res.status(201).json({ bike: out(result.bike), answered: result.answered });
  } catch (err) {
    if (isDuplicate(err)) return res.status(409).json({ error: "That bike was just added. Refresh the page." });
    throw err;
  }
});

/** Edit a bike. Bikes already in riders' garages keep the name they were saved with. */
router.patch("/admin/bikes/:id", async (req, res) => {
  const userId = await requireSuperAdmin(req, res);
  if (userId == null) return;
  const id = Number(req.params.id);
  const listed = await db.select().from(bikeLibraryTable);
  if (!listed.some(b => b.id === id)) return res.status(404).json({ error: NOT_FOUND });
  // Other bikes' spelling only: renaming a make's last bike may change how it's written.
  const input = parseBikeInput(req.body, listed.filter(b => b.id !== id).map(b => b.make));
  if ("error" in input) return res.status(400).json({ error: input.error });
  const dup = overlappingBike(listed, input, id);
  if (dup) return res.status(409).json({ error: `${dup.make} ${dup.model} is already listed for ${years(dup)}. Change the years so they don't overlap.` });
  try {
    const [bike] = await db.update(bikeLibraryTable).set({ ...input, updatedBy: userId, updatedAt: new Date() }).where(eq(bikeLibraryTable.id, id)).returning();
    if (!bike) return res.status(404).json({ error: NOT_FOUND });
    return res.json({ bike: out(bike) });
  } catch (err) {
    if (isDuplicate(err)) return res.status(409).json({ error: "That bike is already listed. Refresh the page." });
    throw err;
  }
});

/** Remove a bike from the pickers. Riders who have it keep it in their garage. */
router.delete("/admin/bikes/:id", async (req, res) => {
  if (await requireSuperAdmin(req, res) == null) return;
  const id = Number(req.params.id);
  const [gone] = Number.isInteger(id) ? await db.delete(bikeLibraryTable).where(eq(bikeLibraryTable.id, id)).returning({ id: bikeLibraryTable.id }) : [];
  if (!gone) return res.status(404).json({ error: NOT_FOUND });
  return res.json({ ok: true });
});

/** Answer requests without adding a bike: it's already listed (`bikeId`), or dismissed. Riders keep their bike either way. */
router.post("/admin/bikes/requests/resolve", async (req, res) => {
  const userId = await requireSuperAdmin(req, res);
  if (userId == null) return;
  const ids = requestIdsFrom(req.body?.requestIds);
  if (ids.length === 0) return res.status(400).json({ error: "Pick a request first." });
  if (req.body?.bikeId != null) {
    const [bike] = await db.select().from(bikeLibraryTable).where(eq(bikeLibraryTable.id, Number(req.body.bikeId) || 0));
    if (!bike) return res.status(404).json({ error: NOT_FOUND });
    return res.json({ answered: await db.transaction(tx => markAdded(tx, ids, bike, userId)) });
  }
  const done = await db.update(bikeRequestsTable).set({ status: "dismissed", resolvedBy: userId, resolvedAt: new Date() })
    .where(and(inArray(bikeRequestsTable.id, ids), eq(bikeRequestsTable.status, "pending"))).returning({ id: bikeRequestsTable.id });
  return res.json({ answered: done.length });
});

export default router;
