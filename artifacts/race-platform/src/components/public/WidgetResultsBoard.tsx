import { useEffect, useState } from "react";
import { useEnduroOverall } from "@/components/organizer/OverallStandings";
import { classOverallRows, classRaces, raceLabel, raceRows, type WidgetMoto } from "@/lib/widgetRaces";

/**
 * The results list shared by the embeddable event widget (/widget/:eventId) and
 * the series widget's event view (/widget/series/:id). Each class has an
 * Overall tab with every rider, and a tab for every race run (heats, mains,
 * motos, enduro tests) with that race's full finishing order, so anyone can
 * find any race they were in. Tapping a rider shows their laps in each race.
 */

export type WidgetResultRow = {
  id: number;
  riderId: number;
  riderName: string;
  raceClass: string | null;
  motoId: number;
  motoName?: string | null;
  position: number | null;
  points?: number | null;
  bibNumber?: string | null;
  lapTimes?: unknown[] | null;
  totalTime?: string | number | null;
  dnf?: boolean | null;
  dns?: boolean | null;
  official?: boolean | null;
  lowerIsBetter?: boolean | null;
  amaNumber?: string | null;
  bikeBrand?: string | null;
};

const BRAND_COLORS: Record<string, { bg: string; text: string }> = {
  "KTM":      { bg: "#FF6600", text: "#ffffff" },
  "Honda":    { bg: "#CC0000", text: "#ffffff" },
  "Gas Gas":  { bg: "#E30613", text: "#ffffff" },
  "Husqvarna":{ bg: "#F5C222", text: "#1a1a1a" },
  "Yamaha":   { bg: "#003087", text: "#ffffff" },
  "Kawasaki": { bg: "#3D9B35", text: "#ffffff" },
  "Suzuki":   { bg: "#FFDE00", text: "#1a1a1a" },
  "Beta":     { bg: "#E8220D", text: "#ffffff" },
};

/** Brand badge colors, matched however the rider typed the brand ("yamaha", "GASGAS"). */
function brandBadge(brand: string | null | undefined): { label: string; bg: string; text: string } | null {
  if (!brand) return null;
  const norm = (b: string) => b.toLowerCase().replace(/[^a-z]/g, "");
  const key = Object.keys(BRAND_COLORS).find(k => norm(k) === norm(brand));
  return key ? { label: key, ...BRAND_COLORS[key] } : null;
}

/** A total time as milliseconds: a ms number, "MM:SS.d" or seconds ("58.4"). */
export function parseTotalTimeMs(totalTime: string | number | null | undefined): number | null {
  if (totalTime == null) return null;
  if (typeof totalTime === "number") return totalTime > 0 ? totalTime : null;
  const colonIdx = totalTime.indexOf(":");
  if (colonIdx >= 0) {
    const mins = parseFloat(totalTime.slice(0, colonIdx));
    const secs = parseFloat(totalTime.slice(colonIdx + 1));
    return !isNaN(mins) && !isNaN(secs) ? Math.round((mins * 60 + secs) * 1000) : null;
  }
  const n = parseFloat(totalTime);
  if (!isNaN(n) && n > 0) return n > 10000 ? n : Math.round(n * 1000);
  return null;
}

/** Lap times as ms: plain numbers, number strings or {lap, time: "MM:SS.d"}. */
function toLapNums(lapTimes: unknown[] | null | undefined): number[] {
  if (!lapTimes) return [];
  return lapTimes.map(item => {
    if (typeof item === "number") return item;
    if (typeof item === "string") { const n = Number(item); return isNaN(n) ? 0 : n; }
    if (item && typeof item === "object" && "time" in item) {
      return parseTotalTimeMs((item as Record<string, unknown>).time as string) ?? 0;
    }
    return 0;
  }).filter(n => n > 0);
}

/** Laps that count for a best lap: motocross skips the start lap. */
function eligibleLapNums(lapTimes: unknown[] | null | undefined, raceStyle?: string | null): number[] {
  return toLapNums(raceStyle === "motocross" ? lapTimes?.slice(1) : lapTimes);
}

function fmtMs(ms: number | null | undefined): string {
  if (!ms || ms <= 0) return "—";
  const totalSec = ms / 1000;
  const m = Math.floor(totalSec / 60);
  const s = (totalSec % 60).toFixed(3);
  return m > 0 ? `${m}:${s.padStart(6, "0")}` : `${Number(s).toFixed(3)}s`;
}

function bestLapMs(laps: number[]): number | null {
  const valid = laps.filter(t => t > 0);
  return valid.length ? Math.min(...valid) : null;
}

function posBadgeStyle(pos: number | null | undefined): React.CSSProperties {
  if (!pos) return { background: "#e2e8f0", color: "#94a3b8" };
  if (pos === 1) return { background: "#eab308", color: "#713f12" };
  if (pos === 2) return { background: "#9ca3af", color: "#1f2937" };
  if (pos === 3) return { background: "#b45309", color: "#fef3c7" };
  return { background: "#e2e8f0", color: "#374151" };
}

const OVERALL = "overall";

export interface WidgetResultsBoardProps {
  eventId: number;
  results: WidgetResultRow[];
  motos: Array<WidgetMoto & { name?: string | null }>;
  raceStyle?: string | null;
  /** The event's classes in its own order; falls back to the classes in the results. */
  classes?: string[];
  /** A class to open first (the series widget opens the class you came from). */
  initialClass?: string;
  loading?: boolean;
  /** Refetch interval while the event is live (enduro overall). */
  refetchMs?: number | false;
  /** Shown when the open class has no results. */
  emptyMessage: string;
  /** AMA number and bike brand when the results don't carry them (series widget). */
  riderInfo?: (riderId: number) => { amaNumber: string | null; bikeBrand: string | null } | undefined;
  /** Horizontal padding, to line up with the host widget. */
  padX?: number;
}

export function WidgetResultsBoard({
  eventId, results, motos, raceStyle, classes: eventClasses, initialClass, loading,
  refetchMs = false, emptyMessage, riderInfo, padX = 20,
}: WidgetResultsBoardProps) {
  const [search, setSearch] = useState("");
  const [activeClass, setActiveClass] = useState(initialClass ?? "");
  const [activeRace, setActiveRace] = useState<string>(OVERALL);
  const [expanded, setExpanded] = useState<string | null>(null);

  const practiceMotoIds = new Set(motos.filter(m => m.type === "practice").map(m => m.id));
  const raceResults = results.filter(r => !practiceMotoIds.has(r.motoId));

  const classes = eventClasses?.length
    ? eventClasses
    : [...new Set(results.map(r => r.raceClass).filter(Boolean))] as string[];
  const shownClass = activeClass && classes.includes(activeClass) ? activeClass : classes[0] ?? "";
  useEffect(() => { if (initialClass) setActiveClass(initialClass); }, [initialClass]);

  const isEnduro = raceStyle === "enduro" || motos.some(m => m.type === "enduro_test");
  const { data: enduroOverall } = useEnduroOverall(eventId, isEnduro, refetchMs);

  const races = classRaces(motos, raceResults, shownClass);
  const race = activeRace === OVERALL ? null : races.find(m => String(m.id) === activeRace) ?? null;
  const searching = !!search.trim();
  const enduroClass = isEnduro && !searching && !race
    ? enduroOverall?.classes.find(c => c.raceClass === shownClass)
    : undefined;

  const classRows = raceResults.filter(r => r.raceClass === shownClass);
  const hasPoints = classRows.some(r => (r.points ?? 0) > 0) || classRows.some(r => r.lowerIsBetter);

  const rows: WidgetResultRow[] = (() => {
    if (searching) {
      // One row per rider and class, their best finish, across every class.
      const q = search.toLowerCase();
      const best = new Map<string, WidgetResultRow>();
      for (const r of raceResults.filter(x => x.riderName.toLowerCase().includes(q))) {
        const key = `${r.riderId}:${r.raceClass}`;
        const ex = best.get(key);
        if (!ex || (r.position ?? 999) < (ex.position ?? 999)) best.set(key, r);
      }
      return [...best.values()].sort((a, b) => (a.position ?? 999) - (b.position ?? 999));
    }
    if (race) return raceRows(raceResults, race.id, shownClass);
    if (enduroClass) {
      return enduroClass.riders.flatMap(er => {
        const row = classRows.find(r => r.riderId === er.riderId);
        return row ? [{ ...row, position: er.position }] : [];
      });
    }
    return classOverallRows(raceResults, motos, shownClass);
  })();

  // All of a rider's sessions in a class in running order, practice included.
  const motoOrder = (id: number) => {
    const m = motos.find(x => x.id === id);
    return (m?.motoNumber ?? 0) * 100000 + id;
  };
  const riderSessions = (riderId: number, raceClass: string | null) =>
    results.filter(r => r.riderId === riderId && r.raceClass === raceClass)
      .sort((a, b) => motoOrder(a.motoId) - motoOrder(b.motoId));
  const motoName = (motoId: number, fallback?: string | null) => {
    const m = motos.find(x => x.id === motoId);
    const i = races.findIndex(x => x.id === motoId);
    return m ? raceLabel(m, shownClass, Math.max(i, 0)) : (fallback ?? "Moto");
  };

  const shownOfficial = rows.length > 0 && rows.every(r => r.official);
  const lastCol = race ? "Time" : enduroClass ? "Total" : hasPoints ? "Pts" : "Finishes";
  const cols = "42px minmax(0, 1fr) 54px 80px 80px";
  const pad = `0 ${padX}px`;

  const pickClass = (cls: string) => { setActiveClass(cls); setActiveRace(OVERALL); setExpanded(null); };
  const tabStyle = (on: boolean): React.CSSProperties => ({
    padding: "10px 14px", fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em",
    border: "none", borderBottom: on ? "2px solid #dc2626" : "2px solid transparent", background: "none",
    color: on ? "#dc2626" : "#64748b", cursor: "pointer", whiteSpace: "nowrap",
  });
  const chipStyle = (on: boolean): React.CSSProperties => ({
    padding: "5px 12px", fontSize: 12, fontWeight: 700, borderRadius: 999, cursor: "pointer", whiteSpace: "nowrap",
    border: `1px solid ${on ? "#dc2626" : "#cbd5e1"}`, background: on ? "#dc2626" : "#ffffff", color: on ? "#ffffff" : "#334155",
  });

  return (
    <div className="wrb">
      {/* Search */}
      <div style={{ padding: `12px ${padX}px`, borderBottom: "1px solid #e2e8f0" }}>
        <input
          type="text"
          aria-label="Search rider name"
          placeholder="Search rider name…"
          value={search}
          onChange={e => { setSearch(e.target.value); setExpanded(null); }}
          style={{ width: "100%", background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 6, color: "#0f172a", padding: "8px 12px", fontSize: 13, outline: "none", boxSizing: "border-box" }}
        />
      </div>

      {/* Class tabs */}
      {!searching && classes.length > 1 && (
        <div role="tablist" aria-label="Class" style={{ padding: pad, borderBottom: "1px solid #e2e8f0", display: "flex", gap: 2, overflowX: "auto" }}>
          {classes.map(cls => (
            <button key={cls} role="tab" aria-selected={cls === shownClass} onClick={() => pickClass(cls)} style={tabStyle(cls === shownClass)}>
              {cls}
            </button>
          ))}
        </div>
      )}

      {/* Overall + one chip per race */}
      {!searching && races.length > 0 && (
        <div role="tablist" aria-label="Race" style={{ padding: `10px ${padX}px`, borderBottom: "1px solid #e2e8f0", display: "flex", gap: 6, overflowX: "auto" }}>
          <button role="tab" aria-selected={!race} onClick={() => { setActiveRace(OVERALL); setExpanded(null); }} style={chipStyle(!race)}>
            Overall
          </button>
          {races.map((m, i) => (
            <button key={m.id} role="tab" aria-selected={race?.id === m.id} onClick={() => { setActiveRace(String(m.id)); setExpanded(null); }} style={chipStyle(race?.id === m.id)}>
              {raceLabel(m, shownClass, i)}
              {m.status === "in_progress" && <span style={{ marginLeft: 6, fontSize: 10 }}>● Live</span>}
            </button>
          ))}
        </div>
      )}

      <div style={{ paddingBottom: 80 }}>
        {loading ? (
          <div style={{ padding: "40px", textAlign: "center", color: "#94a3b8", fontSize: 13 }}>Loading results…</div>
        ) : rows.length === 0 ? (
          <div style={{ padding: "48px 20px", textAlign: "center", color: "#64748b", fontSize: 13 }}>
            {searching ? "No riders found matching that name." : race ? "No results in this race yet." : emptyMessage}
          </div>
        ) : (
          <>
            <div style={{ padding: `8px ${padX}px 0`, display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 13, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.04em", color: "#0f172a" }}>
                {searching ? "Search results" : race ? `${shownClass} · ${raceLabel(race, shownClass, races.indexOf(race))}` : `${shownClass} · Overall`}
              </span>
              <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", color: shownOfficial ? "#15803d" : "#b45309" }}>
                {shownOfficial ? "✓ Official" : "Unofficial"}
              </span>
            </div>

            {/* Header row */}
            <div className="wrb-row" style={{ display: "grid", gridTemplateColumns: cols, padding: `8px ${padX}px`, borderBottom: "1px solid #e2e8f0", fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: "#64748b" }}>
              <span>Pos</span>
              <span>Rider</span>
              <span style={{ textAlign: "center" }}>Laps</span>
              <span style={{ textAlign: "right" }}>Best</span>
              <span style={{ textAlign: "right" }}>{lastCol}</span>
            </div>

            {rows.map(row => {
              const sessions = riderSessions(row.riderId, row.raceClass);
              const raced = sessions.filter(m => !practiceMotoIds.has(m.motoId));
              const shown = race ? sessions.filter(m => m.motoId === race.id) : raced;
              const laps = shown.flatMap(m => toLapNums(m.lapTimes));
              const bl = bestLapMs(shown.flatMap(m => eligibleLapNums(m.lapTimes, raceStyle)));
              const enduro = enduroClass?.riders.find(er => er.riderId === row.riderId)?.enduro;
              const finishes = raced.map(m => m.dnf ? "DNF" : m.dns ? "DNS" : (m.position ?? "–")).join("-");
              const last = race ? fmtMs(parseTotalTimeMs(row.totalTime))
                : enduro ? (enduro.status === "dq" ? "DQ" : fmtMs(enduro.totalMs))
                : hasPoints ? (() => { const p = raced.reduce((s, r) => s + (r.points ?? 0), 0); return p > 0 ? String(p) : "—"; })()
                : finishes || "—";
              const key = `${row.riderId}:${row.raceClass}`;
              const isExpanded = expanded === key;
              const info = riderInfo?.(row.riderId);
              const ama = row.amaNumber ?? info?.amaNumber ?? null;
              const brandName = row.bikeBrand ?? info?.bikeBrand ?? null;
              const brand = brandBadge(brandName);
              const out = row.dnf ? "DNF" : row.dns ? "DNS" : null;

              return (
                <div key={key} style={{ borderBottom: "1px solid #f1f5f9" }}>
                  <div
                    role="button"
                    tabIndex={0}
                    aria-expanded={isExpanded}
                    onClick={() => setExpanded(isExpanded ? null : key)}
                    onKeyDown={e => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setExpanded(isExpanded ? null : key))}
                    className="wrb-row"
                    style={{ display: "grid", gridTemplateColumns: cols, padding: `10px ${padX}px`, cursor: "pointer", background: isExpanded ? "#f8fafc" : "transparent" }}
                  >
                    <div style={{ display: "flex", alignItems: "center" }}>
                      <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", minWidth: 26, height: 26, padding: "0 4px", borderRadius: 13, fontSize: 11, fontWeight: 800, ...posBadgeStyle(out ? null : row.position) }}>
                        {out ?? row.position ?? "—"}
                      </span>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: 2, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: "#0f172a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {row.riderName}
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap", fontSize: 11, color: "#64748b" }}>
                        {searching && <span style={{ background: "#f1f5f9", borderRadius: 3, padding: "1px 5px" }}>{row.raceClass}</span>}
                        {row.bibNumber && <span>#{row.bibNumber}</span>}
                        {ama && <span>AMA# {ama}</span>}
                        {brand ? (
                          <span style={{ display: "inline-block", background: brand.bg, color: brand.text, fontSize: 9, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.05em", borderRadius: 3, padding: "1px 6px" }}>{brand.label}</span>
                        ) : brandName ? <span>{brandName}</span> : null}
                        {!race && !enduroClass && hasPoints && raced.length > 1 && <span title="Finish in each race">{finishes}</span>}
                        {enduro && enduro.penaltyMs > 0 && <span style={{ color: "#b45309" }}>+{fmtMs(enduro.penaltyMs)} penalty</span>}
                        {enduro && enduro.status === "incomplete" && <span style={{ color: "#b45309" }}>{enduro.completedRuns}/{enduro.requiredRuns} runs</span>}
                        {race && (row.points ?? 0) > 0 && <span>{row.points} pts</span>}
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, color: "#64748b" }}>{laps.length || "—"}</div>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", fontSize: 12, color: "#15803d", fontVariantNumeric: "tabular-nums" }}>{fmtMs(bl)}</div>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", fontSize: 12, fontVariantNumeric: "tabular-nums", color: lastCol === "Pts" ? "#dc2626" : "#475569", fontWeight: lastCol === "Pts" ? 700 : 500 }}>
                      {last}
                    </div>
                  </div>

                  {isExpanded && (
                    <div style={{ background: "#f8fafc", padding: `12px ${padX}px 16px`, borderTop: "1px solid #e2e8f0" }}>
                      <div style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: "#64748b", marginBottom: 10 }}>
                        Every race · {row.riderName}
                      </div>
                      {sessions.length === 0 && <div style={{ fontSize: 12, color: "#64748b" }}>No lap data available.</div>}
                      {sessions.map(s => {
                        const sLaps = toLapNums(s.lapTimes);
                        const sBest = bestLapMs(eligibleLapNums(s.lapTimes, raceStyle));
                        const sTotal = parseTotalTimeMs(s.totalTime);
                        const isPractice = practiceMotoIds.has(s.motoId);
                        return (
                          <div key={s.id} style={{ marginBottom: 14 }}>
                            <div style={{ fontSize: 11, fontWeight: 700, color: "#dc2626", marginBottom: 8, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                              <span style={{ textTransform: "uppercase", letterSpacing: "0.05em" }}>{motoName(s.motoId, s.motoName)}</span>
                              {isPractice && <span style={{ fontSize: 9, color: "#475569", background: "#e2e8f0", borderRadius: 3, padding: "1px 5px", textTransform: "uppercase" }}>Practice · not scored</span>}
                              {!isPractice && s.position != null && !s.dnf && !s.dns && <span style={{ fontSize: 10, color: "#475569" }}>P{s.position}</span>}
                              {s.dnf && <span style={{ color: "#dc2626", fontSize: 10 }}>DNF</span>}
                              {s.dns && <span style={{ color: "#64748b", fontSize: 10 }}>DNS</span>}
                              <span style={{ marginLeft: "auto", display: "flex", gap: 10, color: "#64748b", fontSize: 10 }}>
                                {sLaps.length > 0 && <span>Best: <span style={{ color: "#15803d" }}>{fmtMs(sBest)}</span></span>}
                                {sTotal && <span>Total: <span style={{ color: "#475569" }}>{fmtMs(sTotal)}</span></span>}
                              </span>
                            </div>
                            {sLaps.length > 0 ? (
                              <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                                {sLaps.map((lap, i) => {
                                  const isBest = (raceStyle !== "motocross" || i > 0) && sBest !== null && lap === sBest;
                                  return (
                                    <div key={i} style={{ background: isBest ? "rgba(22,163,74,0.08)" : "#f1f5f9", border: `1px solid ${isBest ? "rgba(22,163,74,0.35)" : "#e2e8f0"}`, borderRadius: 5, padding: "4px 10px", fontSize: 12, color: isBest ? "#15803d" : "#374151", fontVariantNumeric: "tabular-nums" }}>
                                      <span style={{ fontSize: 9, color: isBest ? "#15803d" : "#64748b", marginRight: 4 }}>L{i + 1}</span>
                                      {fmtMs(lap)}
                                      {isBest && <span style={{ fontSize: 9, marginLeft: 4 }}>★</span>}
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <div style={{ fontSize: 12, color: "#64748b" }}>No laps recorded.</div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </>
        )}
      </div>

      <style>{`
        .wrb div[role=button]:focus-visible, .wrb button:focus-visible { outline: 2px solid #dc2626; outline-offset: -2px; }
        /* Phones: narrower number columns so rider names fit. */
        @media (max-width: 440px) { .wrb-row { grid-template-columns: 34px minmax(0, 1fr) 34px 66px 56px !important; padding-left: 12px !important; padding-right: 12px !important; } }
      `}</style>
    </div>
  );
}
