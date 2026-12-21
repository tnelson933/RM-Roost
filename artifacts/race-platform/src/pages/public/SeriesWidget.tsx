import { useState, useEffect } from "react";
import { WidgetResultsBoard, type WidgetResultRow } from "@/components/public/WidgetResultsBoard";
import { useParams } from "wouter";
import rmLogo from "@assets/rm-logo.png";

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

function posBadge(pos: number | null | undefined): React.CSSProperties {
  if (!pos) return { background: "#e2e8f0", color: "#94a3b8" };
  if (pos === 1) return { background: "#eab308", color: "#713f12" };
  if (pos === 2) return { background: "#9ca3af", color: "#1f2937" };
  if (pos === 3) return { background: "#b45309", color: "#fef3c7" };
  return { background: "#e2e8f0", color: "#374151" };
}

interface SeriesEvent {
  id: number; name: string; date: string | null; status: string; location: string | null; state: string;
}

interface SeriesInfo {
  id: number; name: string; season: number; classes: string[]; eventIds: number[]; events: SeriesEvent[];
}

interface StandingRow {
  position: number; riderId: number; riderName: string; raceClass: string;
  totalScore: number; eventsEntered: number; amaNumber: string | null; bikeBrand: string | null;
  events: Array<{ eventId: number; eventName: string; eventScore: number; attended: boolean; motos: number[] }>;
}

interface RaceResult {
  id: number; riderId: number; riderName: string; raceClass: string | null;
  position: number | null; bibNumber: string | null; lapTimes: unknown[] | null;
  totalTime: string | null; motoId: number; dnf: boolean | null; dns: boolean | null;
}

interface Moto {
  id: number; name: string | null; motoNumber: number | null; raceClass: string | null;
  eventId: number; status: string;
}

type View = "standings" | "event";

export default function SeriesWidget() {
  const params = useParams<{ seriesId: string }>();
  const seriesId = parseInt(params.seriesId || "0");

  const [series, setSeries] = useState<SeriesInfo | null>(null);
  const [standings, setStandings] = useState<StandingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  const [view, setView] = useState<View>("standings");
  const [activeClass, setActiveClass] = useState("");
  const [selectedEventId, setSelectedEventId] = useState<number | null>(null);
  const [selectedEventName, setSelectedEventName] = useState("");

  const [eventResults, setEventResults] = useState<RaceResult[]>([]);
  const [eventMotos, setEventMotos] = useState<Moto[]>([]);
  const [eventRaceStyle, setEventRaceStyle] = useState<string | null>(null);
  const [eventLoading, setEventLoading] = useState(false);
  const [activeEventClass, setActiveEventClass] = useState("");

  useEffect(() => {
    if (!seriesId) return;
    Promise.all([
      fetch(`/api/public/series/${seriesId}`).then(r => (r.ok ? r.json() : null)),
      fetch(`/api/public/series/${seriesId}/standings`).then(r => (r.ok ? r.json() : null)),
    ]).then(([info, stands]) => {
      // A failed standings request must not look like an empty series.
      setLoadFailed(stands === null);
      // A failed series lookup leaves `series` null so the not-found state renders.
      setSeries(info && Array.isArray(info.events) ? info : null);
      setStandings(Array.isArray(stands) ? stands : []);
      setLoading(false);
    }).catch(() => { setLoadFailed(true); setLoading(false); });
  }, [seriesId]);

  useEffect(() => {
    if (!selectedEventId) return;
    setEventLoading(true);
    setEventResults([]);
    setEventMotos([]);
    setEventRaceStyle(null);

    const doFetch = (showLoader = false) => {
      if (showLoader) setEventLoading(true);
      return Promise.all([
        fetch(`/api/events/${selectedEventId}/results`).then(r => (r.ok ? r.json() : [])),
        fetch(`/api/events/${selectedEventId}/motos`).then(r => (r.ok ? r.json() : [])),
        fetch(`/api/events/${selectedEventId}`).then(r => r.ok ? r.json() : null),
      ]).then(([results, motos, event]) => {
        setEventResults(Array.isArray(results) ? results : []);
        setEventMotos(Array.isArray(motos) ? motos : []);
        setEventRaceStyle(typeof event?.raceStyle === "string" ? event.raceStyle : null);
        setEventLoading(false);
      }).catch(() => setEventLoading(false));
    };

    doFetch(true);

    // Auto-refresh every 30s when the selected event is live (race_day status)
    const selectedEvent = series?.events.find(e => e.id === selectedEventId);
    const isLive = selectedEvent?.status === "race_day";
    if (!isLive) return;
    const interval = setInterval(() => doFetch(false), 30_000);
    return () => clearInterval(interval);
  }, [selectedEventId, series]);

  const riderInfoMap = new Map<number, { amaNumber: string | null; bikeBrand: string | null }>(
    standings.map(s => [s.riderId, { amaNumber: s.amaNumber, bikeBrand: s.bikeBrand }])
  );

  const classes = [...new Set(standings.map(s => s.raceClass))].sort();
  const displayClass = activeClass || classes[0] || "";
  const classStandings = standings.filter(s => s.raceClass === displayClass).sort((a, b) => a.position - b.position);
  const eventColumns = classStandings[0]?.events || [];

  const goToEvent = (eventId: number, eventName: string, cls?: string) => {
    setSelectedEventId(eventId);
    setSelectedEventName(eventName);
    setActiveEventClass(cls ?? "");
    setView("event");
  };

  const goBack = () => {
    setView("standings");
  };

  if (loading) {
    return (
      <div style={{ fontFamily: "system-ui, sans-serif", background: "#ffffff", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ color: "#dc2626", fontSize: 13, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.12em", opacity: 0.7 }}>Loading Series…</div>
      </div>
    );
  }

  if (!series || loadFailed) {
    return (
      <div style={{ fontFamily: "system-ui, sans-serif", background: "#ffffff", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ color: "#dc2626", fontSize: 13 }}>{loadFailed && series ? "Couldn't load standings. Refresh to try again." : "Series not found."}</div>
      </div>
    );
  }

  return (
    <div style={{ fontFamily: "system-ui, -apple-system, sans-serif", background: "#ffffff", minHeight: "100vh", color: "#0f172a", paddingBottom: 64 }}>

      {/* ── Header ───────────────────────────────────────────── */}
      <div style={{ background: "#f8fafc", borderBottom: "1px solid #e2e8f0", padding: "14px 18px" }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            {view === "event" && (
              <button
                onClick={goBack}
                style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "#dc2626", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", background: "none", border: "none", cursor: "pointer", marginBottom: 8, padding: 0 }}
              >
                ← Series Standings
              </button>
            )}
            <div style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.14em", color: "#dc2626", marginBottom: 3 }}>
              Championship Series · {series.season}
            </div>
            <div style={{ fontSize: 19, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.03em", lineHeight: 1.2, color: "#0f172a" }}>
              {view === "event" ? selectedEventName : series.name}
            </div>
            {view === "event" && (
              <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>{series.name}</div>
            )}
          </div>
          <div style={{ flexShrink: 0 }}>
            <div style={{ background: view === "standings" ? "rgba(220,38,38,0.08)" : "rgba(22,163,74,0.08)", border: `1px solid ${view === "standings" ? "rgba(220,38,38,0.35)" : "rgba(22,163,74,0.35)"}`, color: view === "standings" ? "#dc2626" : "#16a34a", borderRadius: 4, padding: "3px 10px", fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em" }}>
              {view === "standings" ? "Championship" : "Race Results"}
            </div>
          </div>
        </div>
      </div>

      {/* ══════════ STANDINGS VIEW ══════════ */}
      {view === "standings" && (
        <>
          {classes.length === 0 ? (
            <div style={{ padding: "48px 20px", textAlign: "center", color: "#94a3b8", fontSize: 13 }}>
              No completed results yet for this series.
            </div>
          ) : (
            <>
              {/* Class tabs */}
              <div style={{ padding: "0 18px", borderBottom: "1px solid #e2e8f0", display: "flex", gap: 2, overflowX: "auto" }}>
                {classes.map(cls => (
                  <button key={cls} onClick={() => setActiveClass(cls)}
                    style={{ padding: "10px 14px", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.07em", border: "none", borderBottom: cls === displayClass ? "2px solid #dc2626" : "2px solid transparent", background: "none", color: cls === displayClass ? "#dc2626" : "#94a3b8", cursor: "pointer", whiteSpace: "nowrap" }}>
                    {cls}
                  </button>
                ))}
              </div>

              {/* Races quick-nav */}
              {series.events.length > 0 && (
                <div style={{ padding: "10px 18px", borderBottom: "1px solid #e2e8f0", display: "flex", gap: 6, overflowX: "auto", alignItems: "center" }}>
                  <span style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: "#94a3b8", whiteSpace: "nowrap" }}>Races:</span>
                  {series.events.map((ev, i) => (
                    <button key={ev.id} onClick={() => goToEvent(ev.id, ev.name, displayClass)}
                      style={{ display: "inline-flex", alignItems: "center", gap: 5, background: "#f1f5f9", border: "1px solid #e2e8f0", borderRadius: 5, color: "#374151", fontSize: 11, fontWeight: 600, padding: "4px 10px", cursor: "pointer", whiteSpace: "nowrap" }}>
                      <span style={{ color: "#dc2626", fontSize: 10, fontWeight: 800 }}>{i + 1}</span>
                      {ev.name}
                      {ev.status === "race_day" && <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#dc2626", display: "inline-block" }} />}
                    </button>
                  ))}
                </div>
              )}

              {classStandings.length > 0 && (
                <div style={{ marginBottom: 8, fontSize: 10, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", color: classStandings.every(s => (s as any).official !== false) ? "#15803d" : "#b45309" }}>
                  {classStandings.every(s => (s as any).official !== false) ? "✓ Official results" : "Unofficial results"}
                </div>
              )}
              {/* Standings table */}
              {classStandings.length === 0 ? (
                <div style={{ padding: "40px 20px", textAlign: "center", color: "#94a3b8", fontSize: 13 }}>
                  No results for {displayClass} yet.
                </div>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  {/* Column headers */}
                  <div style={{ display: "grid", gridTemplateColumns: `38px 1fr${eventColumns.map(() => " 70px").join("")} 52px 64px`, padding: "8px 18px", borderBottom: "1px solid #e2e8f0", fontSize: 9, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: "#94a3b8", minWidth: 320 }}>
                    <span>Pos</span>
                    <span>Rider</span>
                    {eventColumns.map((ev, i) => (
                      <button key={ev.eventId} onClick={() => goToEvent(ev.eventId, ev.eventName, displayClass)}
                        style={{ textAlign: "center", background: "none", border: "none", color: "#94a3b8", cursor: "pointer", padding: "0 2px", fontSize: 9, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", display: "flex", flexDirection: "column", alignItems: "center", gap: 1 }}>
                        <span style={{ color: "#dc2626", fontSize: 8, fontWeight: 800 }}>R{i + 1}</span>
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 62 }}>{ev.eventName}</span>
                      </button>
                    ))}
                    <span style={{ textAlign: "center" }}>Evts</span>
                    <span style={{ textAlign: "right" }}>Pts</span>
                  </div>

                  {classStandings.map(row => (
                    <div key={row.riderId} style={{ display: "grid", gridTemplateColumns: `38px 1fr${eventColumns.map(() => " 70px").join("")} 52px 64px`, padding: "9px 18px", borderBottom: "1px solid #f1f5f9", alignItems: "center", minWidth: 320, background: row.position === 1 ? "rgba(220,38,38,0.03)" : "transparent" }}>
                      {/* Pos */}
                      <div>
                        <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 26, height: 26, borderRadius: "50%", fontSize: 11, fontWeight: 800, ...posBadge(row.position) }}>
                          {row.position}
                        </span>
                      </div>
                      {/* Rider info */}
                      <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0, paddingRight: 6 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: "#0f172a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {row.riderName}
                        </div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center" }}>
                          {row.amaNumber && (
                            <span style={{ fontSize: 10, color: "#94a3b8" }}>AMA# {row.amaNumber}</span>
                          )}
                          {row.bikeBrand && BRAND_COLORS[row.bikeBrand] && (
                            <span style={{ display: "inline-block", background: BRAND_COLORS[row.bikeBrand].bg, color: BRAND_COLORS[row.bikeBrand].text, fontSize: 9, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.05em", borderRadius: 3, padding: "1px 6px" }}>
                              {row.bikeBrand}
                            </span>
                          )}
                        </div>
                      </div>
                      {/* Per-event scores */}
                      {eventColumns.map(ev => {
                        const evData = row.events.find(e => e.eventId === ev.eventId);
                        return (
                          <div key={ev.eventId} style={{ textAlign: "center" }}>
                            {evData?.attended ? (
                              <div>
                                <div style={{ fontSize: 12, fontWeight: 800, color: "#0f172a" }}>{evData.eventScore}</div>
                                <div style={{ fontSize: 9, color: "#94a3b8" }}>{evData.motos?.join("·")}</div>
                              </div>
                            ) : (
                              <div style={{ fontSize: 11, color: "#cbd5e1" }}>—</div>
                            )}
                          </div>
                        );
                      })}
                      {/* Events entered */}
                      <div style={{ textAlign: "center", fontSize: 12, color: "#94a3b8" }}>{row.eventsEntered}</div>
                      {/* Total */}
                      <div style={{ textAlign: "right", fontSize: 15, fontWeight: 900, color: "#dc2626" }}>{row.totalScore}</div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* ══════════ EVENT DRILL-DOWN VIEW ══════════ */}
      {view === "event" && (
        <>
          <WidgetResultsBoard
            key={selectedEventId ?? 0}
            eventId={selectedEventId ?? 0}
            results={eventResults as unknown as WidgetResultRow[]}
            motos={eventMotos as any[]}
            raceStyle={eventRaceStyle}
            initialClass={activeEventClass || undefined}
            loading={eventLoading}
            refetchMs={series?.events.find(e => e.id === selectedEventId)?.status === "race_day" ? 30_000 : false}
            emptyMessage="No results recorded for this race."
            riderInfo={id => riderInfoMap.get(id)}
            padX={18}
          />
        </>
      )}

      {/* ── Footer ───────────────────────────────────────────── */}
      <div style={{ position: "fixed", bottom: 0, left: 0, right: 0, background: "#f8fafc", borderTop: "1px solid #e2e8f0", padding: "7px 16px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <img src={rmLogo} alt="RM Roost" style={{ width: 22, height: 22, objectFit: "contain" }} />
          <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.1 }}>
            <span style={{ fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.08em", color: "#dc2626" }}>RM</span>
            <span style={{ fontSize: 9, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.12em", color: "#dc2626" }}>Roost</span>
          </div>
        </div>
        <div style={{ fontSize: 11, color: "#94a3b8", textAlign: "right" }}>
          {view === "standings"
            ? `${standings.length} rider${standings.length !== 1 ? "s" : ""} · ${classes.length} class${classes.length !== 1 ? "es" : ""}`
            : `${selectedEventName}`}
        </div>
      </div>

      <style>{`
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: #ffffff; }
        input::placeholder { color: #94a3b8; }
        ::-webkit-scrollbar { width: 4px; height: 4px; }
        ::-webkit-scrollbar-track { background: #f1f5f9; }
        ::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 2px; }
        div[role=button]:focus-visible { outline: 2px solid #dc2626; outline-offset: -2px; }
      `}</style>
    </div>
  );
}
