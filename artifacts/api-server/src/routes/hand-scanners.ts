/**
 * Hand scanners: handheld RFID scanners on cellular or Wi-Fi (enduro
 * checkpoints, sections) that send reads straight to RM Roost, with no RM
 * Connect laptop. Each scanner is a reader (connection = "hand_scanner"), so it
 * appears on the Course Map and its reads are routed like any reader's.
 *
 * A scanner either
 *  - runs the RM Handheld app and pairs with a 6-digit code (the normal way); or
 *  - opens the RM Roost scanner page (/scan) in its browser and pairs with the
 *    same kind of code. Both time each scan on the device, corrected to RM
 *    Roost's clock, and queue scans while offline; or
 *  - posts reads itself from its own app to the scanner's upload URL.
 *
 * Organizer (session):  GET  /readers/hand-scanners
 *                       GET  /readers/hand-scanners/races     (races and the spots in each)
 *                       POST /readers/hand-scanners           { name?, eventId?, spot? }
 *                       POST /readers/hand-scanners/:id/code
 *                       POST /readers/hand-scanners/:id/places { eventId, spot }
 *                       DELETE /readers/hand-scanners/:id/places/:eventId
 *                       (remove with DELETE /readers/:id)
 * Public:               POST /scanner/pair                    { code }
 *                       GET  /timing/readers/:token/scanner   (token = credential)
 *                       GET  /timing/readers/:token/riders?eventId=
 */
import { Router, type Request } from "express";
import { clientAddress } from "../lib/clientAddress";
import { randomInt, randomUUID } from "crypto";
import { db } from "@workspace/db";
import {
  connectorPairingCodesTable,
  enduroTimeChecksTable,
  eventReaderAssignmentsTable,
  eventsTable,
  motosTable,
  readersTable,
  usersTable,
} from "@workspace/db/schema";
import { and, desc, eq, gt, gte, inArray, isNull, ne, notInArray, sql } from "drizzle-orm";
import { findReaderByToken } from "../lib/ingestAuth";
import { logger } from "../lib/logger";
import { handheldRiders } from "../lib/handheldRiders";
import { nameForSpot, placeOnSpot, spotsFor } from "../lib/handheldSpots";
import { spotKey } from "../lib/scanSpots";
import { isLive, isOver, raceDays, type RaceDays } from "../lib/raceDays";

const router = Router();

export const HAND_SCANNER = "hand_scanner";
const CODE_TTL_MS = 15 * 60_000;
const PAIR_WINDOW_MS = 10 * 60_000;
const PAIR_MAX_FAILURES = 20;
// Platform-wide backstop against guessing from many addresses at once. Each
// address adds at most PAIR_MAX_FAILURES and addresses can't be forged, so one
// caller alone can't trip it and block pairing for every club (audit S-16).
const PAIR_MAX_FAILURES_ALL = 500;
const pairFailures = new Map<string, number[]>();
let allPairFailures: number[] = [];


async function callerClub(req: Request): Promise<{ userId: number; clubId: number } | null> {
  const userId = (req.session as any)?.userId as number | undefined;
  if (!userId) return null;
  const [user] = await db.select({ clubId: usersTable.clubId }).from(usersTable).where(eq(usersTable.id, userId));
  return user?.clubId != null ? { userId, clubId: user.clubId } : null;
}

/** A fresh 6-digit code for one scanner; earlier unused codes for it stop working. */
async function newScannerCode(clubId: number, readerId: number, userId: number) {
  await db.update(connectorPairingCodesTable).set({ usedAt: new Date() })
    .where(and(eq(connectorPairingCodesTable.readerId, readerId), isNull(connectorPairingCodesTable.usedAt)));
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const [clash] = await db.select({ id: connectorPairingCodesTable.id }).from(connectorPairingCodesTable)
      .where(and(eq(connectorPairingCodesTable.code, code), isNull(connectorPairingCodesTable.usedAt), gt(connectorPairingCodesTable.expiresAt, new Date())))
      .limit(1);
    if (clash) continue;
    const expiresAt = new Date(Date.now() + CODE_TTL_MS);
    await db.insert(connectorPairingCodesTable).values({ clubId, code, createdBy: userId, expiresAt, readerId });
    return { code, expiresAt: expiresAt.toISOString() };
  }
  return null;
}

type Placement = { days: RaceDays; eventId: number; eventName: string; eventDate: string; role: string; label: string | null; sequence: number | null; place?: string | null; spot: string };

const ROLE_NAMES: Record<string, string> = {
  start: "Start",
  finish: "Finish",
  split: "Split",
  time_check: "Time check",
};

export function describePlacement(p: Pick<Placement, "role" | "label" | "sequence" | "place">): string {
  const role = ROLE_NAMES[p.role] ?? p.role;
  // The time check's or test's own name: "Section 4 (time check)", "Test 1 (start)".
  if (p.place) return `${p.place} (${role.toLowerCase()})`;
  if (p.label) return `${p.label} (${role.toLowerCase()})`;
  return p.role === "split" && p.sequence ? `Split ${p.sequence}` : role;
}

/** Events that may still be on somewhere in the US: a rough cut, before raceDays() decides. */
const mayBeOn = () => gte(sql`coalesce(${eventsTable.endDate}, ${eventsTable.date})`, new Date(Date.now() - 86_400_000).toISOString().slice(0, 10));

/** Events with a moto on the track now. */
async function eventsRunning(eventIds: number[]): Promise<Set<number>> {
  if (eventIds.length === 0) return new Set();
  const rows = await db.select({ id: motosTable.eventId }).from(motosTable).where(and(inArray(motosTable.eventId, eventIds), eq(motosTable.status, "in_progress")));
  return new Set(rows.map(r => r.id));
}

/** Where each reader sits on the Course Map of current and upcoming events. Events whose dates have passed are left out. */
async function placementsFor(readerIds: number[]): Promise<Map<number, Placement[]>> {
  const map = new Map<number, Placement[]>();
  if (readerIds.length === 0) return map;
  const rows = await db
    .select({
      readerId: eventReaderAssignmentsTable.readerId,
      eventId: eventReaderAssignmentsTable.eventId,
      eventName: eventsTable.name,
      event: eventsTable,
      testName: motosTable.name,
      checkName: enduroTimeChecksTable.name,
      role: eventReaderAssignmentsTable.role,
      label: eventReaderAssignmentsTable.label,
      sequence: eventReaderAssignmentsTable.sequence,
      motoId: eventReaderAssignmentsTable.motoId,
      timeCheckId: eventReaderAssignmentsTable.timeCheckId,
    })
    .from(eventReaderAssignmentsTable)
    .innerJoin(eventsTable, eq(eventReaderAssignmentsTable.eventId, eventsTable.id))
    .leftJoin(motosTable, eq(eventReaderAssignmentsTable.motoId, motosTable.id))
    .leftJoin(enduroTimeChecksTable, eq(eventReaderAssignmentsTable.timeCheckId, enduroTimeChecksTable.id))
    .where(and(
      inArray(eventReaderAssignmentsTable.readerId, readerIds),
      mayBeOn(),
      ne(eventsTable.status, "cancelled"),
    ))
    .orderBy(eventsTable.date);
  const running = await eventsRunning([...new Set(rows.map(r => r.eventId))]);
  for (const r of rows) {
    if (r.readerId == null) continue;
    const days = raceDays(r.event, running.has(r.eventId));
    if (isOver(days)) continue;
    const list = map.get(r.readerId) ?? [];
    const place = r.testName ?? r.checkName ?? null;
    if (!list.some(p => p.eventId === r.eventId && p.spot === spotKey(r) && p.label === r.label)) {
      list.push({ days, eventId: r.eventId, eventName: r.eventName, eventDate: r.event.date, role: r.role, label: r.label, sequence: r.sequence, place, spot: spotKey(r) });
    }
    map.set(r.readerId, list);
  }
  return map;
}

// ── Races and spots ──────────────────────────────────────────────────────────

const RACE_GONE = "That race couldn't be found. Refresh Reader Setup and pick it again.";
const SPOT_GONE = "That spot isn't in this race any more. Pick the spot again.";

type Db = Pick<typeof db, "select">;

/** One of the club's races with everything needed to work out its spots. */
async function clubRace(clubId: number, eventId: number, tx: Db = db) {
  const [event] = await tx.select({ id: eventsTable.id, name: eventsTable.name, date: eventsTable.date, raceStyle: eventsTable.raceStyle })
    .from(eventsTable).where(and(eq(eventsTable.id, eventId), eq(eventsTable.clubId, clubId)));
  if (!event) return null;
  const [tests, checks, assignments, readers] = await Promise.all([
    tx.select({ id: motosTable.id, name: motosTable.name, motoNumber: motosTable.motoNumber }).from(motosTable)
      .where(and(eq(motosTable.eventId, eventId), eq(motosTable.type, "enduro_test"))),
    tx.select({ id: enduroTimeChecksTable.id, name: enduroTimeChecksTable.name, checkNumber: enduroTimeChecksTable.checkNumber })
      .from(enduroTimeChecksTable).where(eq(enduroTimeChecksTable.eventId, eventId)),
    tx.select().from(eventReaderAssignmentsTable).where(eq(eventReaderAssignmentsTable.eventId, eventId)),
    tx.select({ id: readersTable.id, name: readersTable.name }).from(readersTable).where(eq(readersTable.clubId, clubId)),
  ]);
  return { ...event, tests, checks, assignments, readerNames: new Map(readers.map(r => [r.id, r.name])) };
}

/** Renumber splits 1..N after one was added or taken away. */
async function renumberSplits(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], eventId: number) {
  const splits = (await tx.select().from(eventReaderAssignmentsTable)
    .where(and(eq(eventReaderAssignmentsTable.eventId, eventId), eq(eventReaderAssignmentsTable.role, "split"))))
    .sort((a, b) => (a.sequence ?? 999) - (b.sequence ?? 999) || a.id - b.id);
  for (const [i, s] of splits.entries()) {
    if (s.sequence === i + 1) continue;
    await tx.update(eventReaderAssignmentsTable)
      .set({ sequence: i + 1, ...(s.label === `Split ${s.sequence}` ? { label: `Split ${i + 1}` } : {}) })
      .where(eq(eventReaderAssignmentsTable.id, s.id));
  }
}

/** Put a handheld on a spot. False when the spot is gone. The event row is locked so two saves can't cross. */
async function savePlace(eventId: number, spot: string, readerId: number): Promise<boolean> {
  return db.transaction(async tx => {
    const [event] = await tx.select({ clubId: eventsTable.clubId }).from(eventsTable).where(eq(eventsTable.id, eventId)).for("update");
    const race = event && await clubRace(event.clubId, eventId, tx);
    const change = race && placeOnSpot(spot, race.raceStyle, race.tests, race.checks, race.assignments, readerId);
    if (!change) return false;
    if (change.removeIds.length) await tx.delete(eventReaderAssignmentsTable).where(inArray(eventReaderAssignmentsTable.id, change.removeIds));
    await tx.insert(eventReaderAssignmentsTable).values(change.add.map(a => ({ ...a, eventId, readerId, role: a.role as "start" | "finish" | "split" | "time_check" })));
    if (change.courseChanged) await renumberSplits(tx, eventId);
    // Same bookkeeping as saving the Course Map: a laptop's older copy doesn't replace this.
    await tx.update(eventsTable).set({ enduroSetupSavedAt: new Date(), ...(change.courseChanged ? { courseSource: "custom" as const } : {}) }).where(eq(eventsTable.id, eventId));
    return true;
  });
}

async function ownScanner(clubId: number, id: unknown) {
  const [reader] = await db.select().from(readersTable)
    .where(and(eq(readersTable.id, Number(id) || 0), eq(readersTable.clubId, clubId), eq(readersTable.connection, HAND_SCANNER)));
  return reader ?? null;
}

// ── Organizer ────────────────────────────────────────────────────────────────

router.get("/readers/hand-scanners", async (req, res) => {
  const caller = await callerClub(req);
  if (!caller) return res.status(401).json({ error: "You're signed out. Sign in again, then try once more." });
  const scanners = await db.select().from(readersTable)
    .where(and(eq(readersTable.clubId, caller.clubId), eq(readersTable.connection, HAND_SCANNER)))
    .orderBy(readersTable.name);
  const placements = await placementsFor(scanners.map(s => s.id));
  // Connected = its newest code was used. (Making a new code retires the older ones.)
  const codes = scanners.length ? await db
    .select({ readerId: connectorPairingCodesTable.readerId, usedAt: connectorPairingCodesTable.usedAt })
    .from(connectorPairingCodesTable)
    .where(inArray(connectorPairingCodesTable.readerId, scanners.map(s => s.id)))
    .orderBy(desc(connectorPairingCodesTable.id)) : [];
  return res.json(scanners.map(s => ({
    id: s.id,
    connectedAt: codes.find(c => c.readerId === s.id)?.usedAt ?? null,
    name: s.name,
    token: s.token,
    lastSeenAt: s.lastSeenAt,
    createdAt: s.createdAt,
    placements: (placements.get(s.id) ?? []).map(p => ({ eventId: p.eventId, eventName: p.eventName, eventDate: p.eventDate, where: describePlacement(p) })),
  })));
});

router.post("/readers/hand-scanners", async (req, res) => {
  const caller = await callerClub(req);
  if (!caller) return res.status(401).json({ error: "You're signed out. Sign in again, then try once more." });
  // With a race and a spot, the handheld is ready as soon as its code is typed in.
  const eventId = Number(req.body?.eventId) || null;
  const spot = typeof req.body?.spot === "string" ? req.body.spot : null;
  const race = eventId ? await clubRace(caller.clubId, eventId) : null;
  if (eventId && !race) return res.status(404).json({ error: RACE_GONE });
  const spotLabel = race && spot ? spotsFor(race.raceStyle, race.tests, race.checks, race.assignments, race.readerNames).find(s => s.key === spot)?.label : undefined;
  if (race && !spotLabel) return res.status(400).json({ error: SPOT_GONE });
  const name = (typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 60) : "") || nameForSpot(spotLabel);
  if (!name) return res.status(400).json({ error: "Give the scanner a name, like \"Section 4 check\"." });
  const [reader] = await db.insert(readersTable)
    .values({ clubId: caller.clubId, name, type: "rfid", token: randomUUID(), connection: HAND_SCANNER })
    .returning();
  if (race && spot && !(await savePlace(race.id, spot, reader.id))) {
    await db.delete(readersTable).where(eq(readersTable.id, reader.id));
    return res.status(400).json({ error: SPOT_GONE });
  }
  const code = await newScannerCode(caller.clubId, reader.id, caller.userId);
  logger.info({ clubId: caller.clubId, readerId: reader.id }, "Hand scanner added");
  return res.status(201).json({ id: reader.id, name: reader.name, token: reader.token, code });
});

// Today's and upcoming races, nearest first, with the spots a handheld can work.
router.get("/readers/hand-scanners/races", async (req, res) => {
  const caller = await callerClub(req);
  if (!caller) return res.status(401).json({ error: "You're signed out. Sign in again, then try once more." });
  const found = await db.select().from(eventsTable)
    .where(and(
      eq(eventsTable.clubId, caller.clubId),
      notInArray(eventsTable.status, ["completed", "cancelled"]),
      mayBeOn(),
    ))
    .orderBy(eventsTable.date)
    .limit(30);
  const running = await eventsRunning(found.map(e => e.id));
  const events = found.filter(e => !isOver(raceDays(e, running.has(e.id))));
  const forReader = Number(req.query.readerId) || null;
  const races = await Promise.all(events.map(e => clubRace(caller.clubId, e.id)));
  return res.json(races.filter(r => r !== null).map(r => ({
    id: r.id, name: r.name, date: r.date, enduro: r.raceStyle === "enduro",
    spots: spotsFor(r.raceStyle, r.tests, r.checks, r.assignments, r.readerNames, forReader),
  })));
});

router.post("/readers/hand-scanners/:id/places", async (req, res) => {
  const caller = await callerClub(req);
  if (!caller) return res.status(401).json({ error: "You're signed out. Sign in again, then try once more." });
  const reader = await ownScanner(caller.clubId, req.params.id);
  if (!reader) return res.status(404).json({ error: "This scanner couldn't be found. It may have been deleted. Refresh Reader Setup." });
  const race = await clubRace(caller.clubId, Number(req.body?.eventId) || 0);
  if (!race) return res.status(404).json({ error: RACE_GONE });
  if (!(await savePlace(race.id, String(req.body?.spot ?? ""), reader.id))) return res.status(400).json({ error: SPOT_GONE });
  return res.json({ ok: true });
});

router.delete("/readers/hand-scanners/:id/places/:eventId", async (req, res) => {
  const caller = await callerClub(req);
  if (!caller) return res.status(401).json({ error: "You're signed out. Sign in again, then try once more." });
  const reader = await ownScanner(caller.clubId, req.params.id);
  const race = reader && await clubRace(caller.clubId, Number(req.params.eventId) || 0);
  if (!race) return res.status(404).json({ error: RACE_GONE });
  await db.transaction(async tx => {
    await tx.delete(eventReaderAssignmentsTable)
      .where(and(eq(eventReaderAssignmentsTable.eventId, race.id), eq(eventReaderAssignmentsTable.readerId, reader.id)));
    const course = race.raceStyle !== "enduro";
    if (course) await renumberSplits(tx, race.id);
    await tx.update(eventsTable).set({ enduroSetupSavedAt: new Date(), ...(course ? { courseSource: "custom" as const } : {}) }).where(eq(eventsTable.id, race.id));
  });
  return res.json({ ok: true });
});

router.post("/readers/hand-scanners/:id/code", async (req, res) => {
  const caller = await callerClub(req);
  if (!caller) return res.status(401).json({ error: "You're signed out. Sign in again, then try once more." });
  const [reader] = await db.select().from(readersTable).where(eq(readersTable.id, Number(req.params.id)));
  if (!reader || reader.connection !== HAND_SCANNER) return res.status(404).json({ error: "This scanner couldn't be found. It may have been deleted. Refresh Reader Setup." });
  if (reader.clubId !== caller.clubId) return res.status(403).json({ error: "Your account doesn't have access to this. If it should, ask your club's owner to check your role on the Team page." });
  const code = await newScannerCode(caller.clubId, reader.id, caller.userId);
  if (!code) return res.status(503).json({ error: "Couldn't create a code right now. Try again." });
  return res.status(201).json(code);
});

// ── Scanner (public) ─────────────────────────────────────────────────────────

router.post("/scanner/pair", async (req, res) => {
  const address = clientAddress(req);
  const now = Date.now();
  const recent = (pairFailures.get(address) ?? []).filter(t => now - t < PAIR_WINDOW_MS);
  allPairFailures = allPairFailures.filter(t => now - t < PAIR_WINDOW_MS);
  if (recent.length >= PAIR_MAX_FAILURES || allPairFailures.length >= PAIR_MAX_FAILURES_ALL) {
    return res.status(429).json({ error: "Too many wrong codes. Get a fresh code from Reader Setup and try again in a few minutes." });
  }
  // Counted as a wrong code before the lookup, so codes sent at the same moment
  // can't all slip past the limit; a code that works takes it back.
  pairFailures.set(address, [...recent, now]);
  allPairFailures.push(now);
  const code = String(req.body?.code ?? "").replace(/\D/g, "");
  const [match] = code.length === 6
    ? await db.select().from(connectorPairingCodesTable).where(and(
      eq(connectorPairingCodesTable.code, code),
      isNull(connectorPairingCodesTable.usedAt),
      gt(connectorPairingCodesTable.expiresAt, new Date()),
    )).limit(1)
    : [];
  if (!match?.readerId) {
    return res.status(400).json({ error: "That code didn't work. Codes last 15 minutes; get a new one from Reader Setup → hand scanners." });
  }
  const claimed = await db.update(connectorPairingCodesTable).set({ usedAt: new Date() })
    .where(and(eq(connectorPairingCodesTable.id, match.id), isNull(connectorPairingCodesTable.usedAt)))
    .returning({ id: connectorPairingCodesTable.id });
  if (claimed.length === 0) return res.status(400).json({ error: "That code was just used. Get a new one from Reader Setup." });
  const [reader] = await db.select().from(readersTable).where(eq(readersTable.id, match.readerId));
  if (!reader) return res.status(404).json({ error: "This scanner was removed. Add it again on Reader Setup." });
  pairFailures.delete(address);
  const reservedAt = allPairFailures.lastIndexOf(now);
  if (reservedAt >= 0) allPairFailures.splice(reservedAt, 1);
  logger.info({ clubId: reader.clubId, readerId: reader.id }, "Hand scanner paired");
  return res.status(201).json({ token: reader.token, name: reader.name });
});

// What the scanner page shows: its name, where it sits on the course, and
// RM Roost's clock so scans are timed on RM Roost's time, not the phone's.
router.get("/timing/readers/:token/scanner", async (req, res) => {
  const reader = await findReaderByToken(req.params.token);
  if (!reader) return res.status(404).json({ error: "This scanner isn't connected any more. Pair it again from Reader Setup." });
  const placements = (await placementsFor([reader.id])).get(reader.id) ?? [];
  return res.json({
    name: reader.name,
    // Only races whose dates are live: a reader works those and no others.
    placements: placements.filter(p => isLive(p.days)).map(p => ({ eventId: p.eventId, eventName: p.eventName, where: describePlacement(p) })),
    // Upcoming ones too, with their dates, so the app changes races by itself with no service.
    races: placements.map(p => ({ eventId: p.eventId, eventName: p.eventName, where: describePlacement(p), spot: p.spot, from: p.days.from.toISOString(), through: p.days.through.toISOString() })),
    serverTime: new Date().toISOString(),
  });
});

// The riders and tags in the race a handheld is working, so it can show who it
// scanned. Only for a race this reader is on, and only while its dates are live.
router.get("/timing/readers/:token/riders", async (req, res) => {
  const reader = await findReaderByToken(req.params.token);
  if (!reader || reader.connection !== HAND_SCANNER) return res.status(404).json({ error: "This scanner isn't connected any more. Pair it again from Reader Setup." });
  const eventId = Number(req.query.eventId);
  const placements = (await placementsFor([reader.id])).get(reader.id) ?? [];
  if (!placements.some(p => p.eventId === eventId && isLive(p.days))) return res.status(403).json({ error: "This scanner isn't on that race today." });
  return res.json({ eventId, riders: await handheldRiders(eventId) });
});

export default router;
