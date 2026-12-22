import { createHmac } from "node:crypto";
import { db, clubsTable, eventsTable, motosTable, raceGasCreditsTable, raceGasSettingsTable, raceResultsTable, ridersTable } from "@workspace/db";
import { and, eq, inArray, isNull, ne, notInArray, sql } from "drizzle-orm";
import { getAppUrl } from "./appUrl";
import { sendEmail } from "./email";
import { brandedEmailHtml, esc } from "./emailLayout";
import { logger } from "./logger";

/**
 * Race Gas: Rocky Mountain ATV gives every rider who races an event a website
 * credit. The internal template ("Race gas example file.xlsx") needs, for each
 * rider, all of: first name (as on their RM account), last name, mailing
 * address, city, state, zip and email.
 *
 * One credit per rider per event, however many races they run. Riders are
 * gathered as their races finish (a rider counts once they've started a
 * finished, non-practice race), then sent to the CRM endpoint set on the
 * admin's Race Gas page, or downloaded as the Excel file. Only riders who agreed
 * to share their details are included (lib/storeCredit.ts); the rest wait as
 * "needs_consent" with no details copied. A rider missing a required field waits
 * as "missing info".
 *
 * A credit goes out one way only: downloading the file claims its credits
 * ("in_file"), so turning on automatic sending later can't send them again.
 *
 * The CRM issues a credit for everything it receives, so RM Roost sends each
 * credit exactly once: a send claims its credits first ("sending"), so two
 * sends can't share one; and when the CRM may have received a post but its
 * answer never came (timeout, dropped connection), those credits become
 * "unconfirmed" and are never retried automatically. An admin checks the CRM
 * and marks them sent or sends them again. Only clear failures (the CRM
 * answered with an error or rejected a credit, or couldn't be reached at all)
 * retry by themselves.
 */

/** With the store, or possibly: never gathered, sent or put in a file again without an admin's say. */
export const HANDED_OVER = ["sent", "sending", "unconfirmed", "in_file"];

/** The rider agreed, checked again at the moment details leave RM Roost. */
const riderAgreed = () => inArray(raceGasCreditsTable.riderId, db.select({ id: ridersTable.id }).from(ridersTable).where(eq(ridersTable.storeCreditConsent, "yes")));

export const RACE_GAS_FIELDS = [
  ["firstName", "First name"],
  ["lastName", "Last name"],
  ["streetAddress", "Mailing address"],
  ["city", "City"],
  ["state", "State"],
  ["zip", "Zipcode"],
  ["email", "Email address"],
] as const;

type RaceGasFields = Record<(typeof RACE_GAS_FIELDS)[number][0], string | null>;

/** Labels of the template fields this rider is missing. */
export function missingRaceGasFields(r: RaceGasFields): string[] {
  return RACE_GAS_FIELDS.filter(([key]) => !String(r[key] ?? "").trim()).map(([, label]) => label);
}

/** The credit's id in the CRM: the same rider and event always give the same id. */
export function raceGasCreditId(eventId: number, riderId: number): string {
  return `rmroost-race-gas-${eventId}-${riderId}`;
}

/** "Organization - Event - Month-Day-Year", as the template asks (e.g. "Ridersclub-Hareandhound-04-10-2018"). */
export function raceGasFileName(clubName: string, eventName: string, date: string): string {
  const [y, m, d] = String(date).slice(0, 10).split("-");
  const part = (s: string) => s.replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, "").trim() || "Event";
  return `${part(clubName)}-${part(eventName)}-${m}-${d}-${y}`;
}

export async function raceGasSettings() {
  const [row] = await db.select().from(raceGasSettingsTable).where(eq(raceGasSettingsTable.id, 1));
  return row ?? { id: 1, enabled: false, showToRiders: false, endpointUrl: null, apiKey: null, amount: "15", updatedAt: new Date() };
}

/**
 * Add (or refresh) a credit for every rider who has raced this event so far
 * (or just one of them). Sent credits are never changed. Returns how many riders have a credit.
 */
export async function gatherRaceGasCredits(eventId: number, onlyRiderId?: number): Promise<number> {
  const [event] = await db.select({ status: eventsTable.status }).from(eventsTable).where(eq(eventsTable.id, eventId));
  if (!event || event.status === "draft") return 0;

  // Raced = has a result in a finished race that isn't practice, and didn't "not start".
  const raced = await db.selectDistinct({ riderId: raceResultsTable.riderId })
    .from(raceResultsTable)
    .innerJoin(motosTable, eq(raceResultsTable.motoId, motosTable.id))
    .where(and(
      eq(raceResultsTable.eventId, eventId),
      eq(motosTable.status, "completed"),
      ne(motosTable.type, "practice"),
      eq(raceResultsTable.dns, false),
      onlyRiderId ? eq(raceResultsTable.riderId, onlyRiderId) : undefined,
    ));
  if (raced.length === 0) return 0;

  const riders = await db.select({
    id: ridersTable.id, firstName: ridersTable.firstName, lastName: ridersTable.lastName,
    streetAddress: ridersTable.streetAddress, city: ridersTable.city, state: ridersTable.homeState,
    zip: ridersTable.zip, email: ridersTable.email, consent: ridersTable.storeCreditConsent,
  }).from(ridersTable).where(inArray(ridersTable.id, raced.map(r => r.riderId)));

  const { amount } = await raceGasSettings();
  for (const r of riders) {
    const agreed = r.consent === "yes";
    const fields: RaceGasFields = !agreed ? { firstName: null, lastName: null, streetAddress: null, city: null, state: null, zip: null, email: null } : {
      firstName: r.firstName?.trim() || null, lastName: r.lastName?.trim() || null,
      streetAddress: r.streetAddress?.trim() || null, city: r.city?.trim() || null,
      state: r.state?.trim().toUpperCase() || null, zip: r.zip?.trim() || null, email: r.email?.trim().toLowerCase() || null,
    };
    const missing = agreed ? missingRaceGasFields(fields) : [];
    const status = !agreed ? "needs_consent" : missing.length ? "missing_info" : "ready";
    await db.insert(raceGasCreditsTable)
      .values({ eventId, riderId: r.id, ...fields, amount: String(amount), status, missingFields: missing })
      .onConflictDoUpdate({
        target: [raceGasCreditsTable.eventId, raceGasCreditsTable.riderId],
        // Profile fixes and a changed answer are picked up; a credit with the store is left alone.
        setWhere: notInArray(raceGasCreditsTable.status, HANDED_OVER),
        set: { ...fields, missingFields: missing, updatedAt: new Date(),
          status: status === "ready" ? sql`case when ${raceGasCreditsTable.status} = 'failed' then 'failed' else 'ready' end` : status },
      });
  }
  return riders.length;
}

/** What the CRM receives for one event (also the shape of the downloaded file's rows). */
export interface RaceGasPayload {
  source: "rm-roost";
  event: { id: number; name: string; date: string; club: string; fileName: string };
  credits: Array<{
    creditId: string; amount: number; firstName: string; lastName: string; mailingAddress: string;
    city: string; state: string; zipcode: string; email: string; riderId: number;
  }>;
}

/** Errors where the request can't have reached the CRM (safe to send again). */
const NOT_DELIVERED = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "EHOSTUNREACH", "ENETUNREACH", "CERT_HAS_EXPIRED", "DEPTH_ZERO_SELF_SIGNED_CERT", "UNABLE_TO_VERIFY_LEAF_SIGNATURE", "ERR_TLS_CERT_ALTNAME_INVALID"]);

export function requestNeverDelivered(err: unknown): boolean {
  const e = err as { cause?: { code?: string }; code?: string };
  const code = e?.cause?.code ?? e?.code;
  return !!code && NOT_DELIVERED.has(code);
}

/**
 * Send this event's ready (and clearly failed) credits to the CRM, if sending
 * is turned on. A 2xx answer marks them sent, unless the CRM lists per-credit
 * rejections ({ results: [{ creditId, ok: false, error }] }). Each credit goes
 * out in one request only (see the note at the top).
 */
export async function sendRaceGasCredits(eventId: number): Promise<{ sent: number; failed: number; unconfirmed?: number; skipped?: string }> {
  const settings = await raceGasSettings();
  if (!settings.enabled || !settings.endpointUrl) return { sent: 0, failed: 0, skipped: "sending is off" };

  const [event] = await db.select({ id: eventsTable.id, name: eventsTable.name, date: eventsTable.date, club: clubsTable.name })
    .from(eventsTable).leftJoin(clubsTable, eq(eventsTable.clubId, clubsTable.id)).where(eq(eventsTable.id, eventId));
  if (!event) return { sent: 0, failed: 0, skipped: "no event" };
  // Claim the credits for this send, so a send running at the same time can't take them too.
  const pending = await db.update(raceGasCreditsTable)
    .set({ status: "sending", updatedAt: new Date() })
    .where(and(eq(raceGasCreditsTable.eventId, eventId), inArray(raceGasCreditsTable.status, ["ready", "failed"]), riderAgreed()))
    .returning();
  if (pending.length === 0) return { sent: 0, failed: 0 };

  const payload: RaceGasPayload = {
    source: "rm-roost",
    event: { id: event.id, name: event.name, date: String(event.date).slice(0, 10), club: event.club ?? "", fileName: raceGasFileName(event.club ?? "", event.name, String(event.date)) },
    credits: pending.map(c => ({
      creditId: raceGasCreditId(eventId, c.riderId), amount: Number(c.amount), riderId: c.riderId,
      firstName: c.firstName ?? "", lastName: c.lastName ?? "", mailingAddress: c.streetAddress ?? "",
      city: c.city ?? "", state: c.state ?? "", zipcode: c.zip ?? "", email: c.email ?? "",
    })),
  };
  const body = JSON.stringify(payload);
  const headers: Record<string, string> = { "Content-Type": "application/json", "User-Agent": "RM-Roost-RaceGas/1" };
  if (settings.apiKey) {
    headers.Authorization = `Bearer ${settings.apiKey}`;
    headers["X-RM-Roost-Signature"] = `sha256=${createHmac("sha256", settings.apiKey).update(body).digest("hex")}`;
  }

  const ids = pending.map(c => c.id);
  let res: Response;
  try {
    res = await fetch(settings.endpointUrl, { method: "POST", headers, body, signal: AbortSignal.timeout(20_000) });
  } catch (err: any) {
    const message = String(err?.cause?.code ?? err?.message ?? err).slice(0, 300);
    if (requestNeverDelivered(err)) {
      // Never reached the CRM: safe to send again later.
      await db.update(raceGasCreditsTable).set({ status: "failed", lastError: `Couldn't reach the CRM (${message})`, updatedAt: new Date() }).where(inArray(raceGasCreditsTable.id, ids));
      logger.warn({ eventId, err: message }, "[race-gas] CRM unreachable; will retry");
      return { sent: 0, failed: pending.length };
    }
    // The CRM may have received it: don't risk a second credit.
    await db.update(raceGasCreditsTable).set({ status: "unconfirmed", lastError: `No answer from the CRM (${message}). Check whether these riders were credited.`, updatedAt: new Date() }).where(inArray(raceGasCreditsTable.id, ids));
    logger.warn({ eventId, err: message }, "[race-gas] no answer from the CRM; marked unconfirmed");
    return { sent: 0, failed: 0, unconfirmed: pending.length };
  }
  try {
    if (!res.ok) {
      // The CRM answered and said no: nothing was credited, so it retries.
      const text = (await res.text().catch(() => "")).slice(0, 200);
      await db.update(raceGasCreditsTable).set({ status: "failed", lastError: `CRM answered ${res.status}${text ? `: ${text}` : ""}`, updatedAt: new Date() }).where(inArray(raceGasCreditsTable.id, ids));
      logger.warn({ eventId, status: res.status }, "[race-gas] CRM refused; will retry");
      return { sent: 0, failed: pending.length };
    }
    const answer = await res.json().catch(() => null) as { results?: Array<{ creditId: string; ok: boolean; error?: string }> } | null;
    const failedIds = new Map((answer?.results ?? []).filter(r => r.ok === false).map(r => [r.creditId, r.error ?? "Rejected by the CRM"]));
    let sent = 0;
    for (const c of pending) {
      const error = failedIds.get(raceGasCreditId(eventId, c.riderId));
      await db.update(raceGasCreditsTable)
        .set(error ? { status: "failed", lastError: error.slice(0, 500), updatedAt: new Date() } : { status: "sent", sentAt: new Date(), lastError: null, updatedAt: new Date() })
        .where(eq(raceGasCreditsTable.id, c.id));
      if (!error) sent++;
    }
    void emailCreditsAdded(eventId);
    logger.info({ eventId, sent, failed: pending.length - sent }, "[race-gas] credits sent");
    return { sent, failed: pending.length - sent };
  } catch (err: any) {
    // The CRM accepted them but recording that failed: hold them so they're never sent twice.
    const message = String(err?.message ?? err).slice(0, 300);
    await db.update(raceGasCreditsTable).set({ status: "unconfirmed", lastError: `The CRM accepted the post but RM Roost couldn't record it (${message}).`, updatedAt: new Date() })
      .where(and(inArray(raceGasCreditsTable.id, ids), eq(raceGasCreditsTable.status, "sending")));
    logger.warn({ eventId, err: message }, "[race-gas] couldn't record the CRM's answer");
    return { sent: 0, failed: 0, unconfirmed: pending.length };
  }
}

/**
 * An admin's decision on unconfirmed credits after checking the CRM:
 * "sent" (the CRM has them) or "resend" (it doesn't; send them again).
 */
export async function resolveUnconfirmedRaceGas(eventId: number, action: "sent" | "resend"): Promise<number> {
  const rows = await db.update(raceGasCreditsTable)
    .set(action === "sent"
      ? { status: "sent", sentAt: new Date(), lastError: null, updatedAt: new Date() }
      : { status: "ready", lastError: null, updatedAt: new Date() })
    .where(and(eq(raceGasCreditsTable.eventId, eventId), eq(raceGasCreditsTable.status, "unconfirmed")))
    .returning({ id: raceGasCreditsTable.id });
  if (action === "sent") void emailCreditsAdded(eventId);
  if (action === "resend" && rows.length) await sendRaceGasCredits(eventId);
  return rows.length;
}

/**
 * The rows for the Excel file. New ones are claimed ("in_file") so they're never
 * also sent automatically; `again` returns the ones already in a file instead.
 */
export async function takeRaceGasFile(eventId: number, again: boolean) {
  if (again) return db.select().from(raceGasCreditsTable).where(and(eq(raceGasCreditsTable.eventId, eventId), eq(raceGasCreditsTable.status, "in_file")));
  return db.update(raceGasCreditsTable).set({ status: "in_file", lastError: null, updatedAt: new Date() })
    .where(and(eq(raceGasCreditsTable.eventId, eventId), inArray(raceGasCreditsTable.status, ["ready", "failed"]), riderAgreed()))
    .returning();
}

/** The file's credits: the store added them ("sent"), or the file wasn't used ("back"). */
export async function resolveRaceGasFile(eventId: number, action: "sent" | "back"): Promise<number> {
  const rows = await db.update(raceGasCreditsTable)
    .set(action === "sent" ? { status: "sent", sentAt: new Date(), updatedAt: new Date() } : { status: "ready", updatedAt: new Date() })
    .where(and(eq(raceGasCreditsTable.eventId, eventId), eq(raceGasCreditsTable.status, "in_file")))
    .returning({ id: raceGasCreditsTable.id });
  // Back to ready: a changed answer or profile applies again.
  if (action === "back") await gatherRaceGasCredits(eventId);
  else void emailCreditsAdded(eventId);
  return rows.length;
}

/** Riders of an older event who were credited outside RM Roost: never credit them again. No emails. */
export async function markAlreadyCredited(eventId: number): Promise<number> {
  const rows = await db.update(raceGasCreditsTable)
    .set({ status: "sent", sentAt: new Date(), notifiedAt: new Date(), lastError: null, updatedAt: new Date() })
    .where(and(eq(raceGasCreditsTable.eventId, eventId), inArray(raceGasCreditsTable.status, ["ready", "failed", "missing_info", "needs_consent"])))
    .returning({ id: raceGasCreditsTable.id });
  return rows.length;
}

/** Tells each rider, once, that the store has their credit. Never throws. */
async function emailCreditsAdded(eventId: number): Promise<void> {
  try {
    if (!(await raceGasSettings()).showToRiders) return;
    const [event] = await db.select({ name: eventsTable.name }).from(eventsTable).where(eq(eventsTable.id, eventId));
    const credits = await db.update(raceGasCreditsTable).set({ notifiedAt: new Date() })
      .where(and(eq(raceGasCreditsTable.eventId, eventId), eq(raceGasCreditsTable.status, "sent"), isNull(raceGasCreditsTable.notifiedAt), riderAgreed()))
      .returning();
    for (const c of credits) {
      if (!c.email || !event) continue;
      const amount = `$${Number(c.amount).toFixed(2).replace(/\.00$/, "")}`;
      const result = await sendEmail(c.email, `${amount} store credit for racing ${event.name}`, brandedEmailHtml({
        appUrl: getAppUrl(),
        preheader: `Rocky Mountain ATV/MC has your ${amount} credit.`,
        eyebrow: "Store credit",
        heading: `${amount} for racing`,
        paragraphs: [
          `Hi ${esc(c.firstName ?? "rider")},`,
          `Thanks for racing <strong>${esc(event.name)}</strong>. We've passed your <strong>${amount}</strong> credit to Rocky Mountain ATV/MC. Sign in at the store with this email address to use it.`,
        ],
        button: { label: "Shop Rocky Mountain ATV/MC", url: `${getAppUrl()}/api/public/store?from=credit_email` },
        note: "You're getting this because you agreed to share your details for store credits. You can change that on the Store credit page of your RM Roost profile.",
      }));
      if (!result.ok) logger.warn({ eventId, riderId: c.riderId }, "[race-gas] credit email not sent");
    }
  } catch (err: any) {
    logger.warn({ eventId, err: err?.message }, "[race-gas] credit emails failed");
  }
}

/** Gather then send; for the race-finished and results-official hooks. Never throws. */
export async function queueRaceGasCredits(eventId: number): Promise<void> {
  try {
    await gatherRaceGasCredits(eventId);
    await sendRaceGasCredits(eventId);
  } catch (err: any) {
    logger.warn({ eventId, err: err?.message }, "[race-gas] gather/send failed");
  }
}

/** Retry anything still waiting (CRM was down), every 15 minutes. */
export function startRaceGasRetries(): void {
  setInterval(async () => {
    try {
      const settings = await raceGasSettings();
      if (!settings.enabled || !settings.endpointUrl) return;
      // A send that stopped midway (server restart) can't be known to have arrived: hold it for an admin.
      await db.update(raceGasCreditsTable)
        .set({ status: "unconfirmed", lastError: "RM Roost restarted while sending. Check whether these riders were credited.", updatedAt: new Date() })
        .where(and(eq(raceGasCreditsTable.status, "sending"), sql`${raceGasCreditsTable.updatedAt} < now() - interval '10 minutes'`));
      const waiting = await db.selectDistinct({ eventId: raceGasCreditsTable.eventId }).from(raceGasCreditsTable)
        .where(inArray(raceGasCreditsTable.status, ["ready", "failed"]));
      for (const { eventId } of waiting) await sendRaceGasCredits(eventId);
    } catch (err: any) {
      logger.warn({ err: err?.message }, "[race-gas] retry pass failed");
    }
  }, 15 * 60_000).unref();
}
