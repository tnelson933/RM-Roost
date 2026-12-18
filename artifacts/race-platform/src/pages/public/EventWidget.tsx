import { Calendar, MapPin, Trophy } from "lucide-react";
import { useParams } from "wouter";
import { useGetEvent, useListResults, useListMotos } from "@workspace/api-client-react";
import { formatEventDates } from "@/lib/eventDates";
import rmLogo from "@assets/rm-logo.png";
import { WidgetResultsBoard, type WidgetResultRow } from "@/components/public/WidgetResultsBoard";

export default function EventWidget() {
  const params = useParams<{ eventId: string }>();
  const eventId = parseInt(params.eventId || "0");

  const { data: event, isLoading: eventLoading } = useGetEvent(eventId, { query: { enabled: !!eventId } as any });
  const isLive = event?.status === "race_day" || (
    event?.status !== "completed" && event?.status !== "draft" &&
    !!event?.date && event.date.substring(0, 10) === new Date().toLocaleDateString("en-CA")
  );

  const { data: results } = useListResults(eventId, {
    query: { enabled: !!eventId, refetchInterval: isLive ? 30_000 : false } as any,
  });
  const { data: motos } = useListMotos(eventId, {
    query: { enabled: !!eventId, refetchInterval: isLive ? 30_000 : false } as any,
  });

  // Practice doesn't count toward the rider count or official status.
  const practiceMotoIds = new Set((motos ?? []).filter(m => (m as any).type === "practice").map(m => m.id));
  const raceResults = (results ?? []).filter(r => !practiceMotoIds.has(r.motoId));

  if (eventLoading) {
    return (
      <div style={{ fontFamily: "system-ui, sans-serif", background: "#ffffff", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ color: "#dc2626", fontSize: 14, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", opacity: 0.7 }}>Loading…</div>
      </div>
    );
  }
  if (!event) {
    return (
      <div style={{ fontFamily: "system-ui, sans-serif", background: "#ffffff", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ color: "#dc2626", fontSize: 14 }}>Event not found.</div>
      </div>
    );
  }

  const isEventToday = !!event.date && event.date.substring(0, 10) === new Date().toLocaleDateString("en-CA");
  const isRaceDayStatus = event.status === "race_day" || (isEventToday && event.status !== "completed" && event.status !== "draft");
  const allOfficial = raceResults.length > 0 && raceResults.every(r => (r as any).official);
  const statusLabel = isRaceDayStatus ? "LIVE"
    : event.status === "completed" ? (allOfficial ? "Final Results" : "Results")
    : event.status.replace(/_/g, " ");
  const statusColor = isRaceDayStatus ? "#dc2626" : event.status === "completed" && allOfficial ? "#16a34a" : "#6b7280";

  return (
    <div style={{ fontFamily: "system-ui, -apple-system, sans-serif", background: "#ffffff", minHeight: "100vh", color: "#0f172a" }}>

      {/* Header */}
      <div style={{ background: "#f8fafc", borderBottom: "1px solid #e2e8f0", padding: "16px 20px" }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            {isLive && (
              <div style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "rgba(220,38,38,0.08)", border: "1px solid rgba(220,38,38,0.35)", color: "#dc2626", borderRadius: 4, padding: "2px 8px", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 8 }}>
                <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#dc2626", display: "inline-block" }} />
                Race Day Live
              </div>
            )}
            <div style={{ fontSize: 20, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.03em", lineHeight: 1.2, color: "#0f172a", marginBottom: 4 }}>
              {event.name}
            </div>
            <div style={{ fontSize: 12, color: "#64748b", display: "flex", gap: 12, flexWrap: "wrap" }}>
              {event.date && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Calendar size={12} aria-hidden />{formatEventDates(event.date, (event as any).endDate)}</span>
              )}
              {event.location && <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><MapPin size={12} aria-hidden />{event.location}{event.state && !event.location.trim().toUpperCase().endsWith(event.state.toUpperCase()) ? `, ${event.state}` : ""}</span>}
              {event.clubName && <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Trophy size={12} aria-hidden />{event.clubName}</span>}
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6, flexShrink: 0 }}>
            <div style={{ background: statusColor + "18", border: `1px solid ${statusColor}55`, color: statusColor, borderRadius: 4, padding: "3px 10px", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em" }}>
              {statusLabel}
            </div>
            {(event as any).imageUrl && (
              <img src={(event as any).imageUrl} alt={event.name} style={{ height: 48, width: "auto", maxWidth: 100, objectFit: "contain", opacity: 0.9, borderRadius: 4 }} />
            )}
          </div>
        </div>
        {(event as any).clubLogoUrl && (
          <div style={{ marginTop: 10 }}>
            <img src={(event as any).clubLogoUrl} alt={event.clubName || ""} style={{ height: 36, width: "auto", objectFit: "contain", opacity: 0.8 }} />
          </div>
        )}
      </div>

      <WidgetResultsBoard
        eventId={eventId}
        results={(results ?? []) as unknown as WidgetResultRow[]}
        motos={(motos ?? []) as any[]}
        raceStyle={event.raceStyle}
        classes={(event.raceClasses as string[] | undefined) ?? undefined}
        refetchMs={isLive ? 30_000 : false}
        emptyMessage={event.status === "completed" || isRaceDayStatus ? "No results in this class yet." : "Results will appear here once racing starts."}
      />

      {/* Fixed footer */}
      <div style={{ position: "fixed", bottom: 0, left: 0, right: 0, background: "#f8fafc", borderTop: "1px solid #e2e8f0", padding: "7px 16px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <img src={rmLogo} alt="RM Roost" style={{ width: 22, height: 22, objectFit: "contain" }} />
          <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.1 }}>
            <span style={{ fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.08em", color: "#dc2626" }}>RM</span>
            <span style={{ fontSize: 9, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.12em", color: "#dc2626" }}>Roost</span>
          </div>
          {isLive && <span style={{ fontSize: 10, color: "#94a3b8", marginLeft: 4 }}>· auto-updates every 30s</span>}
        </div>
        {raceResults.length > 0 && (
          <div style={{ fontSize: 11, color: "#94a3b8" }}>
            {new Set(raceResults.map(r => r.riderId)).size} riders
          </div>
        )}
      </div>

      <style>{`
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: #ffffff; }
        input::placeholder { color: #94a3b8; }
        ::-webkit-scrollbar { width: 4px; height: 4px; }
        ::-webkit-scrollbar-track { background: #f1f5f9; }
        ::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 2px; }
      `}</style>
    </div>
  );
}
