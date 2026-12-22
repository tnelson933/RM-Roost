import { Router, type RequestHandler } from "express";
import { cannotAdd, isRepeatRead, looksMissed, REFUSED_WINDOW_MS, refusalKind, RefusalThrottle, type RaceWindow, type RefusalKind } from "@workspace/race-day-engine/refused-reads";
import { getDb, parseJsonArr } from "../db";
import { addPastCrossing, resolveRider } from "./timing";

/**
 * Reads that reached this computer but weren't counted: kept with the reason and
 * shown on the race they belong to. Same answers as the cloud
 * (api-server lib/refusedReads.ts and routes/refused-reads.ts).
 */
const router = Router();
const throttle = new RefusalThrottle();

export const captureRefusedReads: RequestHandler = (req, res, next) => {
  if (req.method !== "POST" || !/^\/timing\/(active\/)?crossing\/?$/.test(req.path)) return next();
  const json = res.json.bind(res);
  res.json = (body: { ok?: boolean; registry?: boolean; message?: unknown; error?: unknown }) => {
    try {
      const refused = res.statusCode === 409 || res.statusCode === 403 || (res.statusCode === 200 && body?.ok === false);
      const reason = String(body?.message ?? body?.error ?? "");
      const tag = req.body?.rfidNumber ?? req.body?.transponder ?? req.body?.transponderId;
      if (refused && tag && !isRepeatRead(reason)) {
        const parsed = new Date(req.body?.crossingTime ?? Date.now());
        const at = Number.isNaN(parsed.getTime()) || parsed.getTime() > Date.now() + 5 * 60_000 ? new Date() : parsed;
        const kind = refusalKind(reason, !!body?.registry);
        if (throttle.accept(String(tag).toUpperCase(), kind, at)) {
          const db = getDb();
          db.prepare("INSERT INTO refused_reads (tag, crossing_time, reason, kind, reader_name) VALUES (?, ?, ?, ?, ?)")
            .run(String(tag).slice(0, 128), at.toISOString(), reason.slice(0, 300), kind, req.body?.readerName ? String(req.body.readerName).slice(0, 120) : null);
          db.prepare("DELETE FROM refused_reads WHERE created_at < datetime('now', '-7 days')").run();
        }
      }
    } catch (err) {
      console.warn("[timing] refused read not kept:", err);
    }
    return json(body);
  };
  next();
};

const NOT_FOUND = "This race couldn't be found. Refresh the page.";
const time = (v: unknown) => (v ? new Date(String(v)) : null);
const windowOf = (moto: any): RaceWindow => ({
  type: moto.type,
  startedAt: time(moto.started_at),
  completedAt: time(moto.completed_at),
  lineup: parseJsonArr<{ riderId?: number }>(moto.lineup).map((e) => e?.riderId).filter((id): id is number => typeof id === "number"),
});
const signedIn: RequestHandler = (req, res, next) =>
  (req.session as any)?.userId ? next() : void res.status(401).json({ error: "You're signed out. Sign in again, then try once more." });
const motoOf = (id: unknown) => getDb().prepare("SELECT * FROM motos WHERE id = ?").get(Number(id) || 0) as any;

router.get("/motos/:motoId/refused-reads", signedIn, (req, res) => {
  const db = getDb();
  const moto = motoOf(req.params.motoId);
  if (!moto) return res.status(404).json({ error: NOT_FOUND });
  const window = windowOf(moto);
  if (!window.startedAt) return res.json({ missed: 0, reads: [] });
  const now = new Date();
  const reads = db.prepare("SELECT * FROM refused_reads WHERE status = 'new' AND crossing_time BETWEEN ? AND ? ORDER BY crossing_time LIMIT 200").all(
    new Date(window.startedAt.getTime() - REFUSED_WINDOW_MS).toISOString(),
    new Date((window.completedAt ?? now).getTime() + REFUSED_WINDOW_MS).toISOString(),
  ) as any[];
  const laps = db.prepare("SELECT rider_id, rfid_number, crossing_time FROM lap_crossings WHERE moto_id = ?").all(moto.id) as any[];
  const nameOf = db.prepare("SELECT first_name, last_name FROM riders WHERE id = ?");
  const list = reads.map((r) => {
    const riderId = resolveRider(r.tag, moto.event_id, moto.type);
    const rider = riderId ? (nameOf.get(riderId) as any) : null;
    const at = new Date(r.crossing_time);
    const theirs = laps.filter((l) => (riderId ? l.rider_id === riderId : String(l.rfid_number).toLowerCase() === String(r.tag).toLowerCase())).map((l) => new Date(l.crossing_time));
    return {
      id: r.id, tag: r.tag, riderId, riderName: rider ? `${rider.first_name} ${rider.last_name}`.trim() : null, crossingTime: at.toISOString(),
      reason: r.reason, readerName: r.reader_name, cannotAdd: cannotAdd(r.kind as RefusalKind, at, window), missed: looksMissed({ kind: r.kind, at, riderId }, window, theirs, now),
    };
  });
  return res.json({ missed: list.filter((r) => r.missed).length, reads: list });
});

router.post("/motos/:motoId/refused-reads/:id/:action", signedIn, (req, res) => {
  const { action } = req.params;
  if (action !== "add" && action !== "dismiss") return res.status(404).json({ error: "This action doesn't exist." });
  const db = getDb();
  const moto = motoOf(req.params.motoId);
  if (!moto) return res.status(404).json({ error: NOT_FOUND });
  const read = db.prepare("SELECT * FROM refused_reads WHERE id = ?").get(Number(req.params.id) || 0) as any;
  if (!read) return res.status(404).json({ error: "This read couldn't be found. Refresh the page." });
  if (read.status !== "new") return res.status(409).json({ error: "Someone already handled this read. Refresh the page." });
  const handled = (status: string) => db.prepare("UPDATE refused_reads SET status = ?, moto_id = ?, handled_by = ?, handled_at = datetime('now') WHERE id = ?")
    .run(status, moto.id, (req.session as any).userId, read.id);
  if (action === "dismiss") { handled("dismissed"); return res.json({ ok: true }); }
  const at = new Date(read.crossing_time);
  const problem = cannotAdd(read.kind, at, windowOf(moto));
  if (problem) return res.status(409).json({ error: problem });
  const lap = addPastCrossing({ motoId: moto.id, rfidNumber: read.tag, riderId: resolveRider(read.tag, moto.event_id, moto.type), at, readerName: read.reader_name });
  handled("added");
  if (!lap) return res.status(409).json({ error: "There's already a lap for this rider at that moment, so nothing was added." });
  return res.json({ ok: true, ...lap });
});

export default router;
