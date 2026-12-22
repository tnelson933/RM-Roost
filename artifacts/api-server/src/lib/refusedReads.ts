import type { Request, RequestHandler, Response } from "express";
import { and, eq, lt } from "drizzle-orm";
import { db, refusedReadsTable } from "@workspace/db";
import { isRepeatRead, refusalKind, RefusalThrottle } from "@workspace/race-day-engine/refused-reads";
import { tagsFromPayload } from "./readerPayload";
import { logger } from "./logger";

/**
 * Keeps every read a reader sent that wasn't counted, with the reason, so an
 * organizer can add it as a lap (routes/refused-reads.ts). Watches the answers of
 * the crossing intake routes instead of each place that refuses one. Handlers name
 * the club in res.locals.ingestClubId once the caller is known.
 */
const INTAKE = /^\/timing\/(crossing|active\/crossing|readers\/[^/]+\/(active\/)?crossing)\/?$/;
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
/** A stranger posting to a club's reader URL can't fill the table. */
const MAX_PER_CLUB_PER_HOUR = 600;

const throttle = new RefusalThrottle();
const counts = new Map<number, { hour: number; n: number }>();

type Answer = { ok?: boolean; registry?: boolean; message?: unknown; error?: unknown; results?: Array<{ rfidNumber?: string; error?: unknown }> };

export const captureRefusedReads: RequestHandler = (req, res, next) => {
  if (req.method !== "POST" || !INTAKE.test(req.path)) return next();
  const json = res.json.bind(res);
  res.json = (body: Answer) => {
    const out = json(body);
    void keep(req, res, body).catch((err) => logger.warn({ err: err?.message }, "refused read not kept"));
    return out;
  };
  next();
};

async function keep(req: Request, res: Response, body: Answer): Promise<void> {
  const clubId = Number(res.locals.ingestClubId);
  if (!clubId || !body || typeof body !== "object") return;
  const text = String(body.message ?? body.error ?? "");
  // 409 and 403 are refusals; so is 200 with ok:false. 422 sends RM Connect to
  // its other address, 5xx and 429 are sent again: neither is final.
  const refused = res.statusCode === 409 || res.statusCode === 403 || (res.statusCode === 200 && body.ok === false);
  const failedTags = new Map((Array.isArray(body.results) ? body.results : []).filter((r) => r?.error && r.rfidNumber).map((r) => [String(r.rfidNumber).toUpperCase(), String(r.error)]));
  if (!refused && failedTags.size === 0) return;

  const hour = Math.floor(Date.now() / 3_600_000);
  const count = counts.get(clubId)?.hour === hour ? counts.get(clubId)! : { hour, n: 0 };
  counts.set(clubId, count);
  const readerName = (res.locals.ingestReader as { name?: string } | undefined)?.name ?? (typeof req.body?.readerName === "string" ? req.body.readerName : null);
  for (const tag of tagsFromPayload(req.body)) {
    const reason = refused ? text : failedTags.get(tag.rfidNumber.toUpperCase());
    if (!reason || isRepeatRead(reason)) continue;
    const parsed = tag.time ? new Date(tag.time as string | number) : new Date();
    const at = Number.isNaN(parsed.getTime()) || parsed.getTime() > Date.now() + 5 * 60_000 ? new Date() : parsed;
    const kind = refusalKind(reason, !!body.registry);
    if (!throttle.accept(`${clubId}:${tag.rfidNumber.toUpperCase()}`, kind, at) || count.n >= MAX_PER_CLUB_PER_HOUR) continue;
    count.n++;
    await db.insert(refusedReadsTable).values({ clubId, tag: tag.rfidNumber.slice(0, 128), crossingTime: at, reason: reason.slice(0, 300), kind, readerName: readerName?.slice(0, 120) ?? null });
  }
  if (count.n % 50 === 1) await db.delete(refusedReadsTable).where(and(eq(refusedReadsTable.clubId, clubId), lt(refusedReadsTable.createdAt, new Date(Date.now() - KEEP_MS))));
}
