/**
 * Token-based reader ingest endpoint.
 *
 * POST /timing/readers/:token/crossing
 *
 * Each physical reader (RFID or Active Transponder Timing) is pointed at its own URL containing
 * its unique token.  The token resolves to a registered reader, which has an
 * event-reader-assignment telling us which test moto + role (start | finish)
 * the reader is covering.  The crossing is then routed directly to the correct
 * moto instead of relying on the "active moto" heuristic.
 *
 * Role enforcement prevents mis-routing:
 *   start  reader  → only processes when the rider's crossing count is even
 *                    (expecting a start toggle)
 *   finish reader  → only processes when the rider's crossing count is odd
 *                    (expecting a finish toggle)
 *   time_check     → records an arrival note (split time) against the check
 */
import { ingestErrorStatus } from "@workspace/race-day-engine/ingest-errors";
import { teamTagRider } from "../lib/teams";
import { tagsFromPayload } from "../lib/readerPayload";
import { gateTrackrRead } from "../lib/trackrRegistry";
import { riderIdForTransponder } from "../lib/riderTransponders";
import express, { Router } from "express";
import { db } from "@workspace/db";
import {
  readersTable,
  eventReaderAssignmentsTable,
  eventsTable,
  lapCrossingsTable,
  rfidAssignmentsTable,
  enduroCheckpointArrivalsTable,
  motosTable,
  registrationsTable,
} from "@workspace/db/schema";
import { eq, and, count, ilike, or, desc, isNotNull, isNull, inArray } from "drizzle-orm";
import { pickEnduroGate } from "@workspace/api-zod";
import { processCrossing, handleFacilityCrossing, handlePing, buildLeaderboard, sseBroadcast, motoForRider, publicIngestError, RiderMotoFinishedError, EnduroCrossingRejected } from "./timing";
import { withMotoLock } from "../services/timing/motoLock";
import { recordSplitCrossing, splitForReader } from "../lib/sectors";
import { processPracticeCrossing } from "./practice";
import { broadcastPracticeBoard } from "../services/practice/liveBoard";
import { practiceSplitFor, recordPracticeSplit } from "../lib/practiceSplits";
import { recomputeEnduroPositionsForEvent } from "../lib/scoring/enduro";
import { recordTagSeen } from "../lib/recentTags";
import { canonicalizeCrossingTimestamp, parseTrustworthyReceivedAt } from "../lib/crossingTimestamp";
import { findReaderByToken } from "../lib/ingestAuth";
import { activePracticeForClub, liveMotoForClub } from "../lib/liveSession";
import { finishedRaceFor } from "../lib/lateScan";
import { addPastCrossing, resolveCrossingRider } from "../services/timing/crossings";
import { scoreMotoPoints } from "../services/scoring/points";
import { parseSpots, recordHandheldArrival, spotKey, spotsInEvent } from "../lib/scanSpots";
import { recordHandheldGateScan, recordWaitingHandheldScans } from "../services/timing/handheldGates";

const router = Router();

/**
 * Answer an enduro gate crossing that failed. Expected rejections (rider
 * finished every run, test finished, wrong gate, run too long) are 200 with
 * ok:false so the reader doesn't retry them; anything else is a 500.
 */
function enduroCrossingError(res: express.Response, err: any) {
  if (err instanceof EnduroCrossingRejected) return res.json({ ok: false, message: err.message });
  return res.status(500).json({ ok: false, message: err?.message ?? "Processing error" });
}

/**
 * Resolve a tag number to a riderId for the given event.
 * Checks event RFID assignments first, then permanent RFID and active-transponder
 * identifiers on the rider record.
 */
async function resolveRider(
  rfidNumber: string,
  eventId: number,
  isActiveTransponderReader: boolean,
): Promise<number | null> {
  const tagNumber = rfidNumber.trim();

  // Group race: any team member's tag counts for the team (its captain's rider id).
  const teamRider = await teamTagRider(tagNumber, eventId);
  if (teamRider) return teamRider;

  // Active IDs assigned for this event take priority over the rider's global
  // identifier, allowing a rider to use different transponders at different
  // events without breaking older event assignments.
  if (isActiveTransponderReader) {
    const [registration] = await db
      .select({ riderId: registrationsTable.riderId })
      .from(registrationsTable)
      .where(and(
        eq(registrationsTable.eventId, eventId),
        ilike(registrationsTable.myLapsTransponderNumber, tagNumber),
      ))
      .limit(1);
    if (registration) return registration.riderId;
  }

  // Event-specific assignment takes priority
  const [assignment] = await db
    .select({ riderId: rfidAssignmentsTable.riderId })
    .from(rfidAssignmentsTable)
    .where(and(eq(rfidAssignmentsTable.eventId, eventId), ilike(rfidAssignmentsTable.rfidNumber, tagNumber)));
  if (assignment) return assignment.riderId;

  // Fall back to permanent RFID sticker or active-transponder identifiers.
  // F2000 hexadecimal values may use a different letter case than the stored ID.
  // A rider may own several (one per bike); any of them times them.
  return riderIdForTransponder(tagNumber);
}

/**
 * Record a split under the moto's lock, the same lock laps use, and publish
 * the leaderboard from inside it so snapshots go out in order.
 */
async function recordSplitLocked(routed: Parameters<typeof recordSplitCrossing>[0]) {
  // In a staggered start the split belongs to the rider's own moto.
  let motoId: number;
  try {
    motoId = await motoForRider(routed.motoId, routed.rfidNumber);
  } catch (err) {
    // A split from a rider whose moto already finished isn't recorded anywhere.
    if (err instanceof RiderMotoFinishedError) return { recorded: false, lapNumber: 0 };
    motoId = routed.motoId;
  }
  const input = { ...routed, motoId };
  return withMotoLock(input.motoId, async () => {
    const result = await recordSplitCrossing(input);
    if (result.recorded) {
      const snapshot = await buildLeaderboard(input.motoId).catch(() => null);
      if (snapshot) sseBroadcast(input.motoId, snapshot);
    }
    return result;
  });
}

/**
 * A handheld's scan from a race that has finished since (it had no service).
 * Counts in that race at the time it was scanned. Null = not one of those: handle
 * it as a live scan. Official results are never changed: the scan is refused, which
 * puts it on the race's card for the organizer to add (lib/refusedReads.ts).
 */
async function recordLateScan({ eventId, reader, rfidNumber, at }: {
  eventId: number; reader: typeof readersTable.$inferSelect; rfidNumber: string; at: Date;
}): Promise<{ status: number; ok: boolean; message: string } | null> {
  const motos = await db.select().from(motosTable).where(and(eq(motosTable.eventId, eventId), inArray(motosTable.status, ["in_progress", "completed"])));
  if (!motos.some((m) => m.status === "completed" && m.completedAt && at.getTime() <= m.completedAt.getTime())) return null;
  const [place] = await db.select({ role: eventReaderAssignmentsTable.role }).from(eventReaderAssignmentsTable).where(and(
    eq(eventReaderAssignmentsTable.eventId, eventId), eq(eventReaderAssignmentsTable.readerId, reader.id),
    isNull(eventReaderAssignmentsTable.motoId), inArray(eventReaderAssignmentsTable.role, ["finish", "split"]),
  )).limit(1);
  if (!place) return null;

  const riderId = await resolveCrossingRider(rfidNumber, eventId, "moto");
  const motoId = finishedRaceFor(at, riderId, motos.map((m) => ({
    id: m.id, type: m.type, status: m.status, startedAt: m.startedAt, completedAt: m.completedAt,
    lineup: (Array.isArray(m.lineup) ? (m.lineup as Array<{ riderId?: number }>) : []).map((e) => e?.riderId).filter((id): id is number => typeof id === "number"),
  })));
  const moto = motos.find((m) => m.id === motoId);
  if (!moto) return null;

  if (place.role === "split") {
    const split = await splitForReader(eventId, reader.id);
    if (!split) return null;
    const { recorded } = await withMotoLock(moto.id, () => recordSplitCrossing({ eventId, motoId: moto.id, split, readerId: reader.id, rfidNumber, riderId, crossingTime: at }));
    return { status: 200, ok: true, message: recorded ? `${split.label} recorded in ${moto.name}` : "Duplicate read ignored" };
  }
  if (moto.resultsFinalizedAt) {
    return { status: 409, ok: false, message: `${moto.name} results are official. The organizer can add this lap on the race's card.` };
  }
  try {
    const lap = await addPastCrossing({ motoId: moto.id, rfidNumber, riderId, at, readerName: `reader:${reader.id}` });
    if (!lap) return { status: 200, ok: true, message: "Duplicate read ignored" };
    await scoreMotoPoints(moto.id).catch(() => {});
    const snapshot = await buildLeaderboard(moto.id).catch(() => null);
    if (snapshot) sseBroadcast(moto.id, { ...snapshot, correction: true });
    return { status: 200, ok: true, message: `Lap ${lap.lapNumber} recorded in ${moto.name}` };
  } catch (err) {
    return { status: ingestErrorStatus(err), ok: false, message: publicIngestError(err) };
  }
}

/** A handheld at an enduro's test or time check: its scans are never practice laps, whatever runs when they arrive. */
async function worksEnduro(reader: typeof readersTable.$inferSelect, eventId: number): Promise<boolean> {
  if (reader.connection !== "hand_scanner") return false;
  const [place] = await db.select({ id: eventReaderAssignmentsTable.id }).from(eventReaderAssignmentsTable).where(and(
    eq(eventReaderAssignmentsTable.eventId, eventId), eq(eventReaderAssignmentsTable.readerId, reader.id),
    or(isNotNull(eventReaderAssignmentsTable.motoId), eq(eventReaderAssignmentsTable.role, "time_check")),
  )).limit(1);
  return !!place;
}

/** True when the reader is a split on any course: its reads must never become laps. */
/**
 * Reads from a split reader on the running practice's course become practice
 * sector splits. Null when no practice is running or the reader isn't one of
 * its splits (the read is then handled as before).
 */
async function practiceSplitReads(
  reader: { id: number; clubId: number },
  tags: Array<{ rfidNumber: string; time: unknown }>,
): Promise<{ recorded: number; split: string } | null> {
  const practice = await activePracticeForClub(reader.clubId);
  const split = practiceSplitFor(practice?.course, reader.id);
  if (!practice || !split) return null;
  let recorded = 0;
  for (const tag of tags) {
    recordTagSeen(reader.clubId, tag.rfidNumber.toUpperCase());
    const receivedAt = new Date();
    const crossingTime = tag.time instanceof Date
      ? tag.time
      : canonicalizeCrossingTimestamp((tag.time as any) ?? receivedAt, receivedAt, { source: "practice_split", readerId: reader.id });
    const result = await recordPracticeSplit({ session: practice, readerId: reader.id, rfidNumber: tag.rfidNumber, crossingTime });
    if (result?.recorded) recorded++;
  }
  if (recorded > 0) void broadcastPracticeBoard(practice.id);
  return { recorded, split: split.label };
}

async function isSplitReader(readerId: number): Promise<boolean> {
  const [row] = await db.select({ id: eventReaderAssignmentsTable.id }).from(eventReaderAssignmentsTable)
    .where(and(eq(eventReaderAssignmentsTable.readerId, readerId), eq(eventReaderAssignmentsTable.role, "split")))
    .limit(1);
  return !!row;
}

function markReaderSeen(readerId: number) {
  db.update(readersTable)
    .set({ lastSeenAt: new Date() })
    .where(eq(readersTable.id, readerId))
    .catch(() => {});
}

/**
 * POST /timing/readers/:token/active/crossing
 *
 * Per-reader version of the facility URL (/timing/active/crossing?clubId=).
 * Same payload formats and moto/practice routing, but the club comes from the
 * reader token instead of a guessable query parameter. Use this URL for
 * hardware that cannot send an Authorization header.
 */
router.post("/timing/readers/:token/active/crossing", async (req, res) => {
  const reader = await findReaderByToken(req.params.token);
  if (!reader) return res.status(404).json({ ok: false, message: "Unknown reader token" });
  markReaderSeen(reader.id);
  res.locals.ingestClubId = reader.clubId;
  const moto = await liveMotoForClub(reader.clubId);
  const split = moto && moto.type !== "enduro_test" ? await splitForReader(moto.eventId, reader.id) : null;
  if (!moto) {
    // A split reader on the running practice's track: sector times, not laps.
    const tags = tagsFromPayload(req.body);
    const practiceResults = await practiceSplitReads(reader, tags);
    if (practiceResults) return res.json({ ok: true, processed: tags.length, ...practiceResults });
  }
  if (!split) {
    // A split reader with no motocross moto running must not score practice laps.
    if (await isSplitReader(reader.id)) {
      return res.status(409).json({ ok: false, message: "Split readers only record sector times during a moto" });
    }
    res.locals.ingestReader = { type: reader.type, name: reader.name };
    return handleFacilityCrossing(req, res, reader.clubId);
  }
  if (!moto) return res.status(409).json({ ok: false, message: "No moto in progress" });

  const tags = tagsFromPayload(req.body);
  const isActive = reader.type === "active_transponder";
  let recorded = 0;
  let refused = 0;
  for (const tag of tags) {
    recordTagSeen(reader.clubId, tag.rfidNumber.toUpperCase());
    const gate = await gateTrackrRead(reader.clubId, { tag: tag.rfidNumber, source: (req.body as any)?.source, machineId: (req.body as any)?.machineId, readerType: reader.type, where: reader.name }, { paired: true });
    if (!gate.ok) { refused++; continue; }
    const receivedAt = new Date();
    const crossingTime = canonicalizeCrossingTimestamp(tag.time ?? receivedAt, receivedAt, { source: "reader_split_direct", readerId: reader.id });
    const riderId = await resolveRider(tag.rfidNumber, moto.eventId, isActive);
    const result = await recordSplitLocked({ eventId: moto.eventId, motoId: moto.id, split, readerId: reader.id, rfidNumber: tag.rfidNumber, riderId, crossingTime });
    if (result.recorded) recorded++;
  }
  return res.json({ ok: true, processed: tags.length, recorded, refused, split: split.label });
});

// POST /timing/readers/:token/ping — connectivity test for a per-reader URL.
router.post("/timing/readers/:token/ping", async (req, res) => {
  const reader = await findReaderByToken(req.params.token);
  if (!reader) return res.status(404).json({ ok: false, message: "Unknown reader token" });
  markReaderSeen(reader.id);
  res.locals.ingestClubId = reader.clubId;
  return handlePing(req, res, reader.clubId);
});

const TAG_FIELDS = ["rfidNumber", "epc", "EPC", "tag", "tagId", "tag_id", "tagID", "uid", "data", "barcode"];
const TIME_FIELDS = ["crossingTime", "scanTime", "readTime", "time", "timestamp"];

/**
 * Hand scanner apps name the tag field differently and post JSON, forms, query
 * strings or plain text. Map the common shapes onto { rfidNumber, crossingTime }.
 */
export function normalizeScanBody(body: unknown, query: Record<string, unknown> = {}): Record<string, unknown> {
  const src: Record<string, unknown> = typeof body === "string"
    ? { rfidNumber: body.trim().split(/[\r\n,;]/)[0] }
    : body && typeof body === "object" && !Array.isArray(body) ? { ...(body as Record<string, unknown>) } : {};
  const pick = (fields: string[]) => {
    for (const k of fields) {
      const v = src[k] ?? query[k];
      if (typeof v === "string" && v.trim()) return v.trim();
      if (typeof v === "number") return String(v);
    }
    return undefined;
  };
  const tag = pick(TAG_FIELDS);
  if (tag) src.rfidNumber = tag.replace(/\s+/g, "");
  if (src.crossingTime == null) {
    const time = pick(TIME_FIELDS);
    if (time) src.crossingTime = /^\d{12,}$/.test(time) ? new Date(Number(time)).toISOString() : time;
  }
  return src;
}

router.post("/timing/readers/:token/crossing", express.text({ type: "text/*" }), (req, _res, next) => {
  req.body = normalizeScanBody(req.body, req.query as Record<string, unknown>);
  next();
}, async (req, res) => {
  const { token } = req.params;
  const body = req.body as {
    rfidNumber?: string;
    crossingTime?: string;
    antennaId?: number;
    eventId?: number;
    receivedAt?: string;
    receivedAtUtc?: string;
    deviceTimezone?: string;
    timeSource?: string;
    source?: string;
    readerReceivedAt?: string;
    /** RM Handheld app: where it was when it made this scan. */
    spots?: string;
  };

  if (!body.rfidNumber) return res.status(400).json({ ok: false, message: "rfidNumber is required" });

  // 1. Resolve reader by token
  const reader = await findReaderByToken(token);
  if (!reader) return res.status(404).json({ ok: false, message: "Unknown reader token" });

  // Record the tag in the live scanner buffer — even if this request ends in
  // a 422 (no checkpoint assignment), so organizers can identify tags.
  recordTagSeen(reader.clubId, String(body.rfidNumber).toUpperCase());

  // 2. Update last-seen (fire-and-forget)
  markReaderSeen(reader.id);
  res.locals.ingestClubId = reader.clubId;

  // RM TrackR registry, before any routing or rider lookup.
  const gate = await gateTrackrRead(reader.clubId, { tag: String(body.rfidNumber), source: body.source ?? body.timeSource, machineId: (body as any).machineId, readerType: reader.type, where: reader.name }, { paired: true });
  if (!gate.ok) return res.status(gate.status).json({ ok: false, registry: true, message: gate.message });

  const serverReceivedAt = new Date();
  const isActiveTransponderReader =
    reader.type === "active_transponder";
  const originalReceipt = parseTrustworthyReceivedAt(
    body.receivedAtUtc ?? body.receivedAt,
    serverReceivedAt,
  );
  const receivedAt = originalReceipt ?? serverReceivedAt;
  const crossingTime = canonicalizeCrossingTimestamp(body.crossingTime ?? receivedAt, receivedAt, {
    source: "reader_token_ingest",
    readerId: reader.id,
    deviceTimezone: body.deviceTimezone,
    timeSource: body.timeSource ?? body.source,
  // A registered active reader is authenticated by its token, so it can attest
  // direct timing even when an older bridge did not include source metadata.
  // Passive reader types deliberately cannot opt into past-skew replacement.
  }, isActiveTransponderReader && originalReceipt !== null);

  // 3. Prefer a running practice whenever the club has no moto actually in
  // progress. An event can remain in race_day status while organizers run a
  // practice, so event status alone must not divert the crossing away from the
  // active practice.
  // A reader token only authorizes its own club. An eventId supplied by the
  // caller must belong to that club, or a token from one club could route
  // crossings into another club's event. Unknown event IDs keep their existing
  // handling (no assignment → 422), so connectors still fall back as before.
  // Deliberately not a 422: RM Connect retries on the facility URL when a 422
  // message mentions "assignment" or "no active race_day event".
  const requestedEventId = Number(body.eventId);
  if (body.eventId != null && Number.isInteger(requestedEventId) && requestedEventId > 0) {
    const [requestedEvent] = await db
      .select({ clubId: eventsTable.clubId })
      .from(eventsTable)
      .where(eq(eventsTable.id, requestedEventId));
    if (requestedEvent && requestedEvent.clubId !== reader.clubId) {
      return res.status(403).json({ ok: false, message: "Event does not belong to this reader's club" });
    }
  }

  if (reader.connection === "hand_scanner" && Number.isInteger(requestedEventId) && requestedEventId > 0) {
    const late = await recordLateScan({ eventId: requestedEventId, reader, rfidNumber: String(body.rfidNumber), at: crossingTime });
    if (late) return res.status(late.status).json({ ok: late.ok, message: late.message });
  }

  const scannedAt = reader.connection === "hand_scanner" && requestedEventId > 0 ? parseSpots(body.spots) : [];
  let eventId = body.eventId ?? null;
  // RM Connect tags reads with the event of the last start_moto it heard. If
  // that moto isn't live any more and a practice is running, the read is a
  // practice lap.
  if (eventId && scannedAt.length === 0 && !(await worksEnduro(reader, Number(eventId)))) {
    const live = await liveMotoForClub(reader.clubId);
    if (live?.eventId !== Number(eventId) && (await activePracticeForClub(reader.clubId))) eventId = null;
  }
  if (!eventId) {
    const activeMoto = await liveMotoForClub(reader.clubId);

    const practiceSplit = activeMoto ? null : await practiceSplitReads(reader, [{ rfidNumber: String(body.rfidNumber), time: crossingTime }]);
    if (practiceSplit) {
      return res.json({ ok: true, message: practiceSplit.recorded ? `${practiceSplit.split} recorded` : `${practiceSplit.split} not recorded (no lap in progress, or already recorded)` });
    }
    if (activeMoto) {
      eventId = activeMoto.eventId;
    } else if (await isSplitReader(reader.id)) {
      // No moto running: a split reader's reads are not practice laps. Not a
      // 422, so RM Connect doesn't retry them on the facility URL.
      return res.status(409).json({ ok: false, message: "Split readers only record sector times during a moto" });
    } else {
      // The newest live practice (same rule as every other ingest path).
      const practice = await activePracticeForClub(reader.clubId);

      if (practice) {
        const result = await processPracticeCrossing(practice, String(body.rfidNumber), crossingTime);
        if ("skipped" in result) {
          return res.json({ ok: false, message: "Practice crossing ignored by the debounce window" });
        }
        return res.json({ ok: true, message: "Practice crossing recorded" });
      }

      const activeEvents = await db
        .select({ id: eventsTable.id })
        .from(eventsTable)
        .where(and(eq(eventsTable.clubId, reader.clubId), eq(eventsTable.status, "race_day")));

      // RM Connect intentionally forwards physical F2000 reads even when a
      // WebSocket start command was missed, so a live practice can still time.
      // Outside a practice, however, an unarmed active-reader tag must not fall
      // through to a scheduled race and start it accidentally. New connectors
      // include eventId whenever they have received start_moto. The exception
      // is a reader the organizer placed as an enduro test gate or time check on
      // today's event: riders start those tests themselves, as with RFID gates.
      if (isActiveTransponderReader) {
        const gate = activeEvents.length === 1
          ? (await db.select({ id: eventReaderAssignmentsTable.id }).from(eventReaderAssignmentsTable)
              .where(and(
                eq(eventReaderAssignmentsTable.eventId, activeEvents[0].id),
                eq(eventReaderAssignmentsTable.readerId, reader.id),
                or(isNotNull(eventReaderAssignmentsTable.motoId), eq(eventReaderAssignmentsTable.role, "time_check")),
              ))
              .limit(1))[0]
          : undefined;
        if (!gate) {
          return res.status(409).json({
            ok: false,
            message: "No active practice or moto is accepting active-transponder crossings",
          });
        }
      }

      if (activeEvents.length === 0) {
        return res.status(422).json({ ok: false, message: "No active race_day event or practice session for this club" });
      }
      if (activeEvents.length > 1) return res.status(422).json({ ok: false, message: "Multiple active events — include eventId in the request body" });
      eventId = activeEvents[0].id;
    }
  }

  // 4. Find all checkpoint assignments for this reader + event
  const incomingAntenna = body.antennaId != null ? Number(body.antennaId) : null;
  // A handheld's scan counts where it was made, even if the handheld has been moved since.
  const spots = scannedAt.length > 0 ? await spotsInEvent(scannedAt, eventId) : [];
  if (scannedAt.length > 0 && spots.length === 0) return res.json({ ok: false, message: "The test or time check this was scanned at isn't in the race any more." });
  const assignments: Array<Pick<typeof eventReaderAssignmentsTable.$inferSelect, "role" | "motoId" | "timeCheckId" | "antennaId">> = spots.length > 0
    ? spots.map((s) => ({ ...s, antennaId: null }))
    : await db
      .select()
      .from(eventReaderAssignmentsTable)
      .where(and(eq(eventReaderAssignmentsTable.eventId, eventId), eq(eventReaderAssignmentsTable.readerId, reader.id)));

  // 4b. Course map (motocross / supercross): the event-wide finish reader scores
  //     laps as usual; split readers only add sector times. Enduro tests keep
  //     their own start/finish gates below.
  const courseAssignment = assignments.find((a) => a.motoId == null && (a.role === "finish" || a.role === "split"));
  if (courseAssignment) {
    const [activeMoto] = await db
      .select()
      .from(motosTable)
      .where(and(eq(motosTable.eventId, eventId), eq(motosTable.status, "in_progress")))
      .orderBy(desc(motosTable.startedAt))
      .limit(1);
    const hasTestGate = activeMoto != null && assignments.some((a) => a.motoId === activeMoto.id);
    if (!activeMoto) {
      if (courseAssignment.role === "split") {
        // Never fall back: a split read must not become a practice or race lap.
        return res.status(409).json({ ok: false, message: "No moto in progress — split reads are only recorded during a moto" });
      }
      // Finish line with no moto running: RM Connect retries on the facility
      // URL, which handles a running practice exactly as before.
      return res.status(422).json({ ok: false, message: "No moto in progress for this course assignment" });
    }
    if (activeMoto.type !== "enduro_test" && !hasTestGate) {
      const rfidNumber = body.rfidNumber!;
      if (courseAssignment.role === "split") {
        const split = await splitForReader(eventId, reader.id);
        if (!split) return res.status(422).json({ ok: false, message: "Reader has no matching checkpoint assignment" });
        const riderId = await resolveRider(rfidNumber, eventId, isActiveTransponderReader);
        const { recorded, lapNumber } = await recordSplitLocked({
          eventId, motoId: activeMoto.id, split, readerId: reader.id, rfidNumber, riderId, crossingTime,
        });
        return res.json({ ok: true, message: recorded ? `${split.label} recorded (lap ${lapNumber})` : `${split.label} already recorded for lap ${lapNumber}` });
      }
      try {
        const result = await processCrossing({
          rfidNumber,
          motoId: activeMoto.id,
          crossingTime,
          readerId: `reader:${reader.id}`,
          antennaId: incomingAntenna ?? undefined,
          readerReceivedAt: body.readerReceivedAt ?? originalReceipt?.toISOString(),
        });
        if (result.debounced) return res.json({ ok: true, message: "Duplicate read ignored" });
        return res.json({ ok: true, message: `Lap ${result.lapNumber} recorded` });
      } catch (err: any) {
        return res.status(ingestErrorStatus(err)).json({ ok: false, message: publicIngestError(err) });
      }
    }
    if (courseAssignment.role === "split" && !hasTestGate) {
      return res.status(409).json({ ok: false, message: "Split readers record sector times on motocross and supercross motos only" });
    }
  }

  if (assignments.length === 0 || assignments.every((a) => a.motoId == null && (a.role === "finish" || a.role === "split"))) {
    return res.status(422).json({ ok: false, message: "Reader has no checkpoint assignment for this event" });
  }

  const rfidNumber = body.rfidNumber!;

  // 5. A handheld at a time check: an unknown tag is refused, so the app can send it again once it has a rider.
  const check = assignments.find((a) => a.role === "time_check" && a.timeCheckId != null);
  if (reader.connection === "hand_scanner" && check && !assignments.some((a) => a.motoId != null)) {
    const riderId = await resolveRider(rfidNumber, eventId, isActiveTransponderReader);
    if (!riderId) return res.json({ ok: false, message: `Tag ${rfidNumber} not assigned to any rider in this event` });
    const first = await recordHandheldArrival({ eventId: Number(eventId), timeCheckId: check.timeCheckId!, riderId, at: crossingTime });
    if (first) recomputeEnduroPositionsForEvent(Number(eventId)).catch(() => {});
    return res.json({ ok: true, message: first ? "Time check arrival recorded" : "Already arrived at this time check" });
  }

  // 5b. Handle time_check role — persist arrival and return
  const timeCheckAssignment = assignments.find((a) => a.role === "time_check");
  if (timeCheckAssignment && assignments.length === 1) {
    if (timeCheckAssignment.timeCheckId) {
      const riderId = await resolveRider(rfidNumber, eventId, isActiveTransponderReader);
      if (riderId) {
        await db
          .insert(enduroCheckpointArrivalsTable)
          .values({
            eventId,
            timeCheckId: timeCheckAssignment.timeCheckId,
            riderId,
            arrivalTime: crossingTime,
            recordedBy: "rfid",
          })
          .onConflictDoUpdate({
            target: [enduroCheckpointArrivalsTable.timeCheckId, enduroCheckpointArrivalsTable.riderId],
            set: { arrivalTime: crossingTime, recordedBy: "rfid", changedAt: new Date() },
          })
          .catch(() => {});
        // Recompute enduro standings asynchronously so penalties/DQ reflect immediately.
        recomputeEnduroPositionsForEvent(eventId).catch(() => {});
      }
    }
    return res.json({ ok: true, message: `Time check arrival recorded (check id ${timeCheckAssignment.timeCheckId})` });
  }

  // 6. Enduro test gates (Course Map). Each test has its own start reader and
  //    finish reader, or one reader for both when it starts and ends in one
  //    spot. A reader can gate more than one test (the same course run as two
  //    tests, or one test's finish next to the next test's start):
  //    pickEnduroGate decides from the rider's runs which test, and which end.
  const gateRows = assignments.filter((a) => a.motoId != null && (a.role === "start" || a.role === "finish"));
  const gates = gateRows.some((a) => a.antennaId != null && a.antennaId === incomingAntenna)
    ? gateRows.filter((a) => a.antennaId === incomingAntenna)
    : gateRows.filter((a) => a.antennaId == null);
  if (gates.length > 0) {
    const riderId = await resolveRider(rfidNumber, eventId, isActiveTransponderReader);
    if (!riderId) {
      return res.json({ ok: false, message: `Tag ${rfidNumber} not assigned to any rider in this event` });
    }
    if (reader.connection === "hand_scanner") {
      return res.json(await recordHandheldGateScan({ eventId: Number(eventId), clubId: reader.clubId, readerId: reader.id, readerName: reader.name, rfidNumber: String(rfidNumber), riderId, at: crossingTime, spots: spots.length > 0 ? spots.map(spotKey).join(",") : null }));
    }
    const gateMotoIds = [...new Set(gates.map((g) => g.motoId!))];
    const tests = await db
      .select({ id: motosTable.id, name: motosTable.name, motoNumber: motosTable.motoNumber, lapCount: motosTable.lapCount, status: motosTable.status })
      .from(motosTable)
      .where(inArray(motosTable.id, gateMotoIds));
    const counts = await db
      .select({ motoId: lapCrossingsTable.motoId, n: count() })
      .from(lapCrossingsTable)
      .where(and(inArray(lapCrossingsTable.motoId, gateMotoIds), eq(lapCrossingsTable.riderId, riderId)))
      .groupBy(lapCrossingsTable.motoId);
    const picked = pickEnduroGate(
      gates.map((g) => ({ motoId: g.motoId!, role: g.role as "start" | "finish" })),
      tests.map((t) => ({
        motoId: t.id,
        name: t.name,
        motoNumber: t.motoNumber ?? 0,
        requiredRuns: Math.max(1, t.lapCount ?? 1),
        status: t.status ?? "scheduled",
        crossings: Number(counts.find((c) => c.motoId === t.id)?.n ?? 0),
      })),
    );
    if ("error" in picked) return res.json({ ok: false, message: picked.error });
    try {
      const result = await processCrossing({
        rfidNumber,
        motoId: picked.motoId,
        crossingTime,
        readerId: `reader:${reader.id}`,
        antennaId: incomingAntenna ?? undefined,
        readerReceivedAt: body.readerReceivedAt ?? originalReceipt?.toISOString(),
        // Re-checked inside the moto lock (the run count above is a fast path).
        enduroRole: picked.role,
      });
      if (result.debounced) return res.json({ ok: true, message: "Duplicate read ignored" });
      void recordWaitingHandheldScans(Number(eventId), riderId).catch((err) => req.log?.warn({ err: err?.message }, "waiting handheld scans not checked"));
      const action = (result as any)?.enduroAction ?? (picked.role === "start" ? "started" : "finished");
      return res.json({ ok: true, message: `Rider ${action} on ${picked.name}` });
    } catch (err: any) {
      return enduroCrossingError(res, err);
    }
  }

  // 7. A time check on this antenna (or reader-wide).
  const assignment =
    assignments.find((a) => a.antennaId !== null && a.antennaId === incomingAntenna) ??
    assignments.find((a) => a.antennaId === null) ??
    null;
  if (assignment?.role === "time_check") {
    if (assignment.timeCheckId) {
      const riderId = await resolveRider(rfidNumber, eventId, isActiveTransponderReader);
      if (riderId) {
        await db
          .insert(enduroCheckpointArrivalsTable)
          .values({
            eventId,
            timeCheckId: assignment.timeCheckId,
            riderId,
            arrivalTime: crossingTime,
            recordedBy: "rfid",
          })
          .onConflictDoUpdate({
            target: [enduroCheckpointArrivalsTable.timeCheckId, enduroCheckpointArrivalsTable.riderId],
            set: { arrivalTime: crossingTime, recordedBy: "rfid", changedAt: new Date() },
          })
          .catch(() => {});
        // Recompute enduro standings asynchronously so penalties/DQ reflect immediately.
        recomputeEnduroPositionsForEvent(eventId).catch(() => {});
      }
    }
    return res.json({ ok: true, message: `Time check arrival recorded (check id ${assignment.timeCheckId})` });
  }
  return res.status(422).json({ ok: false, message: "Reader has no matching checkpoint assignment" });
});

export default router;
