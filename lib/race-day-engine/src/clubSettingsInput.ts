/**
 * Checks for Admin → Forms / Race Classes / Brand Contingencies saves
 * (PUT /clubs/:clubId/settings). Riders open the waiver links at registration,
 * so only files uploaded to RM Roost's storage are accepted there.
 */

export type DefaultClass = { id: string; name: string; details?: string };

export const MAX_CLASS_NAME = 80;
export const MAX_CLASS_DETAILS = 2000;
export const MAX_CLASSES = 200;
export const MAX_BRAND_NAME = 60;
export const MAX_BRANDS = 200;
export const MAX_ACKNOWLEDGEMENT = 50_000;

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** A waiver PDF link: null clears it; otherwise a file uploaded to RM Roost (/api/storage/…). */
export function checkPdfUrl(value: unknown, what: string): Result<string | null> {
  if (value === null || value === "") return { ok: true, value: null };
  if (typeof value !== "string" || !/^\/api\/storage\/[A-Za-z0-9/_.-]+$/.test(value) || value.includes("..")) {
    return { ok: false, error: `Upload the ${what} as a PDF with the Choose PDF button.` };
  }
  return { ok: true, value };
}

/**
 * The club's class templates with optional rules text. Blank entries and repeats
 * of a name (ignoring case and spacing) are dropped, keeping the first, so a
 * club that already has duplicates can still save.
 */
export function checkDefaultClasses(value: unknown): Result<DefaultClass[]> {
  if (!Array.isArray(value)) return { ok: false, error: "Race classes didn't save. Refresh the page and try again." };
  if (value.length > MAX_CLASSES) return { ok: false, error: `A club can keep up to ${MAX_CLASSES} race classes.` };
  const seen = new Set<string>();
  const out: DefaultClass[] = [];
  for (const raw of value) {
    const c = raw as { id?: unknown; name?: unknown; details?: unknown } | null;
    const name = typeof c?.name === "string" ? c.name.trim().replace(/\s+/g, " ") : "";
    if (!name) continue;
    if (name.length > MAX_CLASS_NAME) return { ok: false, error: `Keep class names to ${MAX_CLASS_NAME} characters or fewer.` };
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const details = typeof c?.details === "string" ? c.details.trim() : "";
    if (details.length > MAX_CLASS_DETAILS) return { ok: false, error: `Keep class rules to ${MAX_CLASS_DETAILS.toLocaleString()} characters or fewer.` };
    const id = typeof c?.id === "string" && c.id.trim() ? c.id.trim().slice(0, 64) : crypto.randomUUID();
    out.push(details ? { id, name, details } : { id, name });
  }
  return { ok: true, value: out };
}

/** Contingency brand names: trimmed; blanks and repeats (ignoring case) are dropped. */
export function checkBrands(value: unknown): Result<string[]> {
  if (!Array.isArray(value)) return { ok: false, error: "Brands didn't save. Refresh the page and try again." };
  if (value.length > MAX_BRANDS) return { ok: false, error: `A club can keep up to ${MAX_BRANDS} brands.` };
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of value) {
    const name = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : "";
    if (!name || seen.has(name.toLowerCase())) continue;
    if (name.length > MAX_BRAND_NAME) return { ok: false, error: `Keep brand names to ${MAX_BRAND_NAME} characters or fewer.` };
    seen.add(name.toLowerCase());
    out.push(name);
  }
  return { ok: true, value: out };
}

const FIELD_TYPES = new Set(["name", "email", "date", "signature", "event_name"]);

/** Signing-field positions on the liability waiver PDF (page and 0–1 fractions of the page). */
export function checkWaiverFields(value: unknown): Result<unknown[] | null> {
  if (value === null) return { ok: true, value: null };
  if (!Array.isArray(value) || value.length > 100) return { ok: false, error: "The signing fields didn't save. Reopen the field editor and try again." };
  for (const raw of value) {
    const f = raw as Record<string, unknown> | null;
    const nums = ["x", "y", "width", "height"].map(k => f?.[k]);
    if (!f || !FIELD_TYPES.has(String(f.type)) || nums.some(n => typeof n !== "number" || !Number.isFinite(n))) {
      return { ok: false, error: "The signing fields didn't save. Reopen the field editor and try again." };
    }
  }
  return { ok: true, value };
}

/**
 * The field layout to keep with a signature: Event Name boxes carry the event's
 * name as it was when signed, so renaming the event never changes a signed waiver.
 */
export function stampEventName<T extends { type: string }>(fields: T[] | null | undefined, eventName: string): Array<T & { value?: string }> | null {
  if (!Array.isArray(fields)) return null;
  return fields.map(f => (f?.type === "event_name" ? { ...f, value: eventName } : f));
}

/** Rider acknowledgement text: null clears it. */
export function checkAcknowledgement(value: unknown): Result<string | null> {
  if (value === null || value === "") return { ok: true, value: null };
  if (typeof value !== "string") return { ok: false, error: "The acknowledgement didn't save. Refresh the page and try again." };
  if (value.length > MAX_ACKNOWLEDGEMENT) return { ok: false, error: `Keep the acknowledgement to ${MAX_ACKNOWLEDGEMENT.toLocaleString()} characters or fewer, or upload it as a PDF.` };
  return { ok: true, value };
}

/**
 * The club's saved classes after an event is saved: a class typed on the event
 * that the club hasn't saved yet is added, so it can be picked next time, and
 * rules changed on the event update the saved class. Only what this save added
 * or changed counts, so a class removed from the saved list doesn't come back
 * from an old event. Null when there's nothing to save.
 */
export function clubClassesAfterEventSave(saved: unknown, event: {
  classes: unknown; classesBefore?: unknown;
  details?: unknown; detailsBefore?: unknown;
}): DefaultClass[] | null {
  const clean = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "");
  const names = (v: unknown) => (Array.isArray(v) ? v.map(clean).filter(Boolean) : []);
  const byName = (v: unknown) => new Map(Object.entries(v && typeof v === "object" && !Array.isArray(v) ? v : {})
    .map(([name, text]) => [clean(name).toLowerCase(), typeof text === "string" ? text.trim() : ""]));
  const had = new Set(names(event.classesBefore).map(n => n.toLowerCase()));
  const details = byName(event.details);
  const detailsBefore = byName(event.detailsBefore);

  const out = (Array.isArray(saved) ? saved : []).map(c => ({ ...c })) as DefaultClass[];
  let changed = false;
  for (const name of names(event.classes)) {
    const key = name.toLowerCase();
    const rules = details.get(key) ?? "";
    if (name.length > MAX_CLASS_NAME || rules.length > MAX_CLASS_DETAILS) continue;
    const known = out.find(c => clean(c.name).toLowerCase() === key);
    if (known) {
      if (rules && rules !== (detailsBefore.get(key) ?? "") && rules !== known.details) { known.details = rules; changed = true; }
    } else if (!had.has(key) && out.length < MAX_CLASSES) {
      const id = crypto.randomUUID();
      out.push(rules ? { id, name, details: rules } : { id, name });
      changed = true;
    }
  }
  return changed ? out : null;
}

export type LibraryTrack = { name: string; address: string | null; city: string | null; state: string | null; zip: string | null };

/**
 * The Track Library entry for a track typed on an event or practice, or null
 * with no name. A part the library wouldn't take (too long, a bad ZIP) is left
 * out; the city is blank for a GPS track that isn't in one.
 */
export function typedLibraryTrack(t: { trackName?: unknown; streetAddress?: unknown; location?: unknown; state?: unknown; zip?: unknown }): LibraryTrack | null {
  const text = (v: unknown, max: number) => {
    const clean = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
    return clean && clean.length <= max ? clean : null;
  };
  const name = text(t.trackName, 120);
  if (!name) return null;
  const state = text(t.state, 40);
  const zip = text(t.zip, 10);
  return {
    name, address: text(t.streetAddress, 200), city: text(t.location, 80),
    state: state === "TBD" ? null : state,
    zip: zip && /^[A-Za-z0-9 -]{3,10}$/.test(zip) && /\d/.test(zip) ? zip : null,
  };
}
