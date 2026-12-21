/**
 * Home screen cards: the next race as a photo hero with a countdown, recent
 * form as finishing badges, one trend chart with a takeaway, and a one-row
 * way into Rocky.
 */
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { GlassBlur } from "@/components/GlassBlur";
import { PressableScale } from "@/components/PressableScale";

import { ChartCard, LineChart } from "@/components/charts";
import type { EventHistory } from "@/components/RaceSubScreens";
import { PositionBadge } from "@/components/RaceStats";
import { CoverBackdrop } from "@/components/RiderPhoto";
import { RockyAvatar } from "@/components/RockyAvatar";
import { PhotoFade } from "@/components/StockBackdrop";
import { fonts } from "@/constants/fonts";
import { useColors } from "@/hooks/useColors";
import { displayDate, placeLabel } from "@/lib/format";
import { countdownLabel } from "@/lib/home";
import { finishTakeaway, paceTakeaway, recentRounds } from "@/lib/season";

export interface NextRace {
  eventId: number;
  eventName: string;
  eventDate: string | null;
  eventEndDate?: string | null;
  eventState: string | null;
  eventLocation: string | null;
  status: string;
  classes: string[];
}

/**
 * Next race over the rider's own background photo (the stock riding photo until
 * they pick one); with no race booked, a prompt to find one. The event's flyer
 * belongs on the event page, never here (owner, 2026-12-16).
 */
export function NextRaceHero({
  race, coverUrl, todayYmd, onOpen, onFind,
}: { race: NextRace | null; coverUrl: string | null | undefined; todayYmd: string; onOpen: () => void; onFind: () => void }) {
  const colors = useColors();
  const label = race ? countdownLabel(race, todayYmd) : null;
  const live = label === "Racing today";
  const date = race?.eventDate
    ? displayDate(race.eventDate).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })
    : null;
  const place = race ? placeLabel(race.eventLocation, race.eventState) : null;
  return (
    <PressableScale
      onPress={race ? onOpen : onFind}
      accessibilityRole="button"
      accessibilityLabel={race ? `Next race: ${race.eventName}, ${label}. Open details.` : "No race booked. Find a race."}
      style={{ marginHorizontal: 16, borderRadius: 16, overflow: "hidden", minHeight: 210, justifyContent: "flex-end", backgroundColor: "#161616" }}
    >
      <CoverBackdrop url={coverUrl} />
      {/* An even scrim plus the bottom fade, so the text reads over a busy or bright photo. */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.45)" }]} />
      <PhotoFade from={0} strength={0.92} />
      <View style={{ padding: 16, gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          {live && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: "#22c55e" }} />}
          <Text style={hs.eyebrow}>{race ? `Next gate drop  ·  ${label}` : "No race booked"}</Text>
        </View>
        <Text style={hs.title} numberOfLines={2}>{race ? race.eventName : "Find your next race"}</Text>
        {race ? (
          <Text style={hs.meta} numberOfLines={1}>{[date, place].filter(Boolean).join("  ·  ")}</Text>
        ) : (
          <Text style={hs.meta}>Open races near you are one tap away.</Text>
        )}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 8 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, flex: 1 }}>
            {(race?.classes ?? []).slice(0, 3).map(c => (
              <View key={c} style={{ backgroundColor: colors.chip, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
                <Text style={{ fontSize: 12, color: colors.onChip, fontFamily: "Barlow_600SemiBold", textTransform: "uppercase", letterSpacing: 0.8 }}>{c}</Text>
              </View>
            ))}
          </View>
          <View style={{ backgroundColor: colors.primary, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 }}>
            <Text style={{ fontSize: 14, color: colors.primaryForeground, fontFamily: "Barlow_600SemiBold", textTransform: "uppercase", letterSpacing: 1 }}>
              {race ? (live ? "Race day" : "Details") : "Find a race"}
            </Text>
          </View>
        </View>
      </View>
    </PressableScale>
  );
}

const hs = StyleSheet.create({
  eyebrow: { fontSize: 13, color: "#FFFFFF", fontFamily: "Barlow_600SemiBold", textTransform: "uppercase", letterSpacing: 1.2, textShadowColor: "rgba(0,0,0,0.45)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
  title: { fontSize: 30, lineHeight: 32, color: "#FFFFFF", fontFamily: "Barlow_600SemiBold", textTransform: "uppercase", textShadowColor: "rgba(0,0,0,0.45)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
  meta: { fontSize: 14, color: "#FFFFFF", fontFamily: fonts.medium, textShadowColor: "rgba(0,0,0,0.45)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
});

/** The last few finishes as podium-coloured badges, oldest on the left. */
export function FormStrip({ history, onOpen }: { history: EventHistory[]; onOpen: (ev: EventHistory) => void }) {
  const colors = useColors();
  const recent = [...history].sort((a, b) => a.eventDate.localeCompare(b.eventDate)).slice(-5);
  if (recent.length === 0) return null;
  return (
    <View style={{ marginHorizontal: 16, backgroundColor: colors.cardOverlay, ...colors.glassEdge, borderRadius: 14, padding: 12, gap: 10 }}>
      <GlassBlur />
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ fontSize: 13, color: colors.mutedForeground, fontFamily: "Barlow_600SemiBold", textTransform: "uppercase", letterSpacing: 1.2 }}>Recent form</Text>
        <Text style={{ fontSize: 12, color: colors.mutedForeground, fontFamily: fonts.medium }}>Latest on the right</Text>
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {recent.map(ev => {
          const finished = ev.motos.some(m => !m.dnf && !m.dns);
          return (
            <PressableScale
              key={`${ev.eventId}-${ev.raceClass}-${ev.riderName ?? ""}`}
              onPress={() => onOpen(ev)}
              accessibilityRole="button"
              accessibilityLabel={`${ev.eventName}: ${ev.bestPosition != null ? `best finish P${ev.bestPosition}` : "no finish"}. Open the Race Report.`}
              scaleTo={0.92}
              style={{ flex: 1, alignItems: "center", gap: 4 }}
            >
              {ev.bestPosition != null
                ? <PositionBadge position={ev.bestPosition} size="sm" />
                : <PositionBadge position={null} dnf={!finished} dns={false} size="sm" />}
              <Text style={{ fontSize: 10, color: colors.mutedForeground, fontFamily: fonts.medium }} numberOfLines={1}>
                {displayDate(ev.eventDate).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
              </Text>
            </PressableScale>
          );
        })}
      </View>
    </View>
  );
}

/** One trend from the last five races: % off the winner's pace, or finishes if pace isn't available. */
export function FormTrendCard({ history }: { history: EventHistory[] }) {
  const colors = useColors();
  const rounds = recentRounds(history, 5);
  const xs = rounds.map(r => displayDate(r.eventDate).toLocaleDateString("en-US", { month: "short", day: "numeric" }));
  const pace = rounds.map(r => (r.pacePct == null ? null : Math.max(0, r.pacePct)));
  const paceVals = pace.filter((v): v is number => v != null);
  const scope = `in your last ${rounds.length} races`;

  if (paceVals.length >= 2) {
    const last = paceVals[paceVals.length - 1];
    const max = Math.max(1, ...paceVals) * 1.2;
    return (
      <View style={{ marginHorizontal: 16 }}>
        <ChartCard
          title="Pace vs the winner"
          right={<Text style={{ fontSize: 24, color: colors.foreground, fontFamily: "Barlow_600SemiBold" }}>{last.toFixed(1)}%</Text>}
          takeaway={paceTakeaway(rounds, scope)}
        >
          <LineChart
            xLabels={xs} padLeft={14} height={80}
            series={[{ data: pace, color: colors.chartYou, area: colors.chartArea, dots: true }]}
            yMin={0} yMax={max} yTicks={[]} yFormat={String}
            marks={[{ index: pace.lastIndexOf(last), value: last, color: colors.chartBest }]}
            accessibilityLabel={`Percent off the winner's pace in your last races: ${paceVals.map(v => `${v.toFixed(1)}%`).join(", ")}.`}
          />
        </ChartCard>
      </View>
    );
  }

  const fin = rounds.map(r => r.avgFinish);
  const finVals = fin.filter((v): v is number => v != null);
  if (finVals.length < 2) return null;
  const worst = Math.max(...finVals);
  return (
    <View style={{ marginHorizontal: 16 }}>
      <ChartCard title="Average moto finish" takeaway={finishTakeaway(rounds)}>
        <LineChart
          xLabels={xs} padLeft={14} height={80}
          series={[{ data: fin, color: colors.chartYou, dots: true }]}
          yMin={0.5} yMax={Math.max(worst + 0.5, 3.5)} invert band={[0.5, 3.5]} yTicks={[]} yFormat={String}
          accessibilityLabel={`Average moto finish in your last races: ${finVals.map(v => `P${Math.round(v)}`).join(", ")}.`}
        />
      </ChartCard>
    </View>
  );
}

/** Rocky in one row (he also floats on every screen). */
export function RockyRow() {
  const colors = useColors();
  const router = useRouter();
  return (
    <PressableScale
      onPress={() => router.push("/mechanic" as any)}
      accessibilityRole="button"
      accessibilityLabel="Ask Rocky, your AI mechanic and riding coach"
      style={{
        marginHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 12, padding: 12,
        backgroundColor: colors.cardOverlay, ...colors.glassEdge, borderRadius: 14,
      }}
    >
      <GlassBlur />
      <RockyAvatar size={34} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 16, color: colors.foreground, fontFamily: "Barlow_600SemiBold", textTransform: "uppercase" }}>Ask Rocky</Text>
        <Text style={{ fontSize: 12, color: colors.mutedForeground, fontFamily: fonts.regular }}>Setup, maintenance and riding tips</Text>
      </View>
      <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
    </PressableScale>
  );
}
