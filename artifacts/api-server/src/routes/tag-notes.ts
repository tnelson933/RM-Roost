/**
 * Notes about tags no rider in the race has. The volunteer with the handheld saw
 * the rider; the organizer has the entries. The handheld sends the number on the
 * bike and a short description, and the organizer gives the tag to that rider
 * (POST /rfid, as at check-in), here or later.
 *
 *   Handheld:  POST /timing/readers/:token/tag-notes   { eventId, tag, scannedAt, riderNumber?, note? }
 *   Organizer: GET  /events/:eventId/tag-notes
 *              GET  /events/:eventId/tag-notes/riders  (who has been scanned, and who hasn't)
 *              POST /events/:eventId/tag-notes/:id     { handled }
 */
import { Router, type Response } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, enduroCheckpointArrivalsTable, eventReaderAssignmentsTable, eventsTable, lapCrossingsTable, splitCrossingsTable, tagNotesTable } from "@workspace/db";
import { normalizeTag } from "@workspace/race-day-engine/crossings";
import { handheldRiders } from "../lib/handheldRiders";
import { findReaderByToken } from "../lib/ingestAuth";
import { getStaffClubId } from "../middleware/staffClub";

const router = Router();
/** A stranger with a reader's token can't fill the table. */
const MAX_PER_READER = 1000;

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "") || null;

router.post("/timing/readers/:token/tag-notes", async (req, res) => {
  const reader = await findReaderByToken(req.params.token);
  if (!reader || reader.connection !== "hand_scanner") return res.status(404).json({ error: "This scanner isn't connected any more. Pair it again from Reader Setup." });
  const eventId = Number(req.body?.eventId);
  const tag = normalizeTag(String(req.body?.tag ?? ""))?.toLowerCase().slice(0, 128);
  const scannedAt = new Date(String(req.body?.scannedAt ?? ""));
  if (!Number.isInteger(eventId) || !tag || Number.isNaN(scannedAt.getTime())) return res.status(400).json({ error: "This note is missing its race, tag or time." });
  // Not only live races: a handheld with no service sends its notes when it's back.
  const [placed] = await db.select({ id: eventsTable.id }).from(eventsTable)
    .innerJoin(eventReaderAssignmentsTable, and(eq(eventReaderAssignmentsTable.eventId, eventsTable.id), eq(eventReaderAssignmentsTable.readerId, reader.id)))
    .where(and(eq(eventsTable.id, eventId), eq(eventsTable.clubId, reader.clubId))).limit(1);
  if (!placed) return res.status(403).json({ error: "This scanner isn't on that race." });

  const mine = and(eq(tagNotesTable.eventId, eventId), eq(tagNotesTable.readerId, reader.id));
  const riderNumber = text(req.body.riderNumber, 20);
  const note = text(req.body.note, 1000);
  if (!riderNumber && !note) {
    // Cleared on the handheld.
    await db.delete(tagNotesTable).where(and(mine, eq(tagNotesTable.tag, tag)));
    return res.json({ ok: true });
  }
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(tagNotesTable).where(mine);
  if (n >= MAX_PER_READER) return res.status(409).json({ error: "This scanner has too many notes for this race." });
  const said = { riderNumber, note, scannedAt, readerName: reader.name };
  await db.insert(tagNotesTable).values({ eventId, readerId: reader.id, tag, ...said })
    .onConflictDoUpdate({ target: [tagNotesTable.eventId, tagNotesTable.readerId, tagNotesTable.tag], set: { ...said, handledAt: null, updatedAt: new Date() } });
  return res.json({ ok: true });
});

/** False (and answered) unless the caller may see this event. */
async function mayManage(eventId: number, res: Response): Promise<boolean> {
  const [event] = Number.isInteger(eventId) && eventId > 0 ? await db.select({ clubId: eventsTable.clubId }).from(eventsTable).where(eq(eventsTable.id, eventId)) : [];
  const staffClubId = getStaffClubId(res);
  if (event && (staffClubId === null || event.clubId === staffClubId)) return true;
  res.status(404).json({ error: "This event couldn't be found. It may have been deleted. Go back to Events and open it again." });
  return false;
}

router.get("/events/:eventId/tag-notes", async (req, res) => {
  const eventId = Number(req.params.eventId);
  if (!(await mayManage(eventId, res))) return;
  const notes = await db.select().from(tagNotesTable).where(eq(tagNotesTable.eventId, eventId)).orderBy(desc(tagNotesTable.scannedAt));
  const owner = new Map((notes.length ? await handheldRiders(eventId) : []).flatMap(r => r.tags.map(t => [t, { id: r.id, name: r.name, bib: r.bib }] as const)));
  return res.json(notes.map(n => ({
    id: n.id, tag: n.tag.toUpperCase(), riderNumber: n.riderNumber, note: n.note, readerName: n.readerName,
    scannedAt: n.scannedAt.toISOString(), handled: n.handledAt !== null, rider: owner.get(n.tag) ?? null,
  })));
});

// A rider whose scans already count has a working tag, so the page offers the others.
router.get("/events/:eventId/tag-notes/riders", async (req, res) => {
  const eventId = Number(req.params.eventId);
  if (!(await mayManage(eventId, res))) return;
  const [riders, ...counted] = await Promise.all([
    handheldRiders(eventId),
    ...[lapCrossingsTable, splitCrossingsTable, enduroCheckpointArrivalsTable].map(t => db.selectDistinct({ riderId: t.riderId }).from(t).where(eq(t.eventId, eventId))),
  ]);
  const scanned = new Set(counted.flat().map(r => r.riderId));
  return res.json(riders.map(r => ({ id: r.id, name: r.name, bib: r.bib, scanned: scanned.has(r.id) })));
});

router.post("/events/:eventId/tag-notes/:id", async (req, res) => {
  const eventId = Number(req.params.eventId);
  if (!(await mayManage(eventId, res))) return;
  if (typeof req.body?.handled !== "boolean") return res.status(400).json({ error: "Nothing to change." });
  const [row] = await db.update(tagNotesTable).set({ handledAt: req.body.handled ? new Date() : null })
    .where(and(eq(tagNotesTable.id, Number(req.params.id) || 0), eq(tagNotesTable.eventId, eventId))).returning({ id: tagNotesTable.id });
  return row ? res.json({ ok: true }) : res.status(404).json({ error: "This note couldn't be found. Refresh the page." });
});

export default router;
