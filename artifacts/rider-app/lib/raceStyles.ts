/** Race style filter on My Races > Near Me. */
export const RACE_STYLES = [
  { key: "motocross",     label: "SX/MX",         spoken: "Supercross and motocross" },
  { key: "enduro",        label: "Enduro",        spoken: "Enduro" },
  { key: "cross_country", label: "Cross Country", spoken: "Cross country" },
] as const;

export type RaceStyle = (typeof RACE_STYLES)[number]["key"];

type Styled = { raceStyle?: string | null };

/** Servers from before the filter don't send raceStyle: then there's nothing to filter by. */
export const canFilterByStyle = (events: Styled[]) => events.some(e => !!e.raceStyle);

/** Races of any picked style; nothing picked is every race. */
export function filterByStyle<T extends Styled>(events: T[], picked: RaceStyle[]): T[] {
  if (picked.length === 0 || !canFilterByStyle(events)) return events;
  return events.filter(e => (picked as string[]).includes(e.raceStyle ?? ""));
}

/** Adds or removes a style, kept in the order shown. */
export function toggleStyle(picked: RaceStyle[], key: RaceStyle): RaceStyle[] {
  return RACE_STYLES.map(s => s.key).filter(k => (k === key ? !picked.includes(k) : picked.includes(k)));
}

/** The choice saved on the phone; anything unreadable or unknown is dropped. */
export function parseSavedStyles(raw: string | null): RaceStyle[] {
  try {
    const saved: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(saved) ? RACE_STYLES.map(s => s.key).filter(k => saved.includes(k)) : [];
  } catch {
    return [];
  }
}

/** "SX/MX", "SX/MX or Enduro", for the empty message. */
export const stylesLabel = (picked: RaceStyle[]) =>
  RACE_STYLES.filter(s => picked.includes(s.key)).map(s => s.label).join(" or ");
