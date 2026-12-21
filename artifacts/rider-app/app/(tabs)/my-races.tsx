import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import * as Location from "expo-location";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  Pressable,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DirtBackground } from "@/components/DirtBackground";
import { GlassBlur } from "@/components/GlassBlur";
import { useColors } from "@/hooks/useColors";
import { useRiderAuth } from "@/context/AuthContext";
import { CheckerStrip } from "@/components/CheckerStrip";
import { BrandBar, brandBarTop } from "@/components/BrandBar";
import {
  EventDetailScreen,
  EventHistory,
  EventsListScreen,
  fmtDateShared as fmtDate,
  fmtLap,
  PointsScreen,
  SeriesStandingsScreen,
  ViewState,
} from "@/components/RaceSubScreens";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function fmtStartTime(t: string | null | undefined): string {
  if (!t) return "";
  const [hStr, mStr] = t.split(":");
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr ?? "0", 10);
  if (isNaN(h)) return t;
  const ampm = h < 12 ? "AM" : "PM";
  const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}

// ─── Types ────────────────────────────────────────────────────────────────────

interface FamilyGate      { gate: number; riderId: number; riderName: string }
interface LineupEntry     { gate: number; riderId: number; riderName: string; bibNumber: string | null; isFamilyMember: boolean }
interface PracticeLap     { riderId: number; lapNumber: number; lapTimeMs: number | null }
interface PracticeLeaderEntry { rank: number; riderId: number | null; riderName: string; bestLapMs: number; isMe: boolean }

interface ScheduleMoto {
  motoId: number;
  motoNumber: number;
  name: string;
  type: string;
  raceClass: string | null;
  status: string;
  lapCount: number | null;
  scheduledTime: string | null;
  startedAt: string | null;
  completedAt: string | null;
  isAnyFamilyMemberInMoto: boolean;
  familyGates: FamilyGate[];
  lineup: LineupEntry[];
  practiceLaps?: PracticeLap[];
  practiceLeaderboard?: PracticeLeaderEntry[];
}

interface ScheduleEvent {
  eventId: number;
  eventName: string;
  eventDate: string | null;
  eventEndDate?: string | null;
  eventState: string | null;
  eventLocation: string | null;
  status: string;
  raceStyle: string;
  classStartTimes: Record<string, string | null>;
  registrations: { riderId: number; riderName: string; raceClass: string | null }[];
  motos: ScheduleMoto[];
}

type FilterTab = "today" | "upcoming" | "near_me" | "history";

interface PublicEvent {
  eventId: number;
  name: string;
  state: string;
  date: string;
  endDate: string | null;
  location: string | null;
  trackName: string | null;
  status: string;
  clubName: string;
}

const FILTER_TABS: { key: FilterTab; label: string; icon: string }[] = [
  { key: "today",    label: "Today",    icon: "zap"      },
  { key: "upcoming", label: "Upcoming", icon: "calendar" },
  { key: "near_me",  label: "Near Me",  icon: "map-pin"  },
  { key: "history",  label: "History",  icon: "award"    },
];

// ─── Shared chip helpers ──────────────────────────────────────────────────────

function chipFor(status: string, colors: ReturnType<typeof useColors>): { label: string; color: string } {
  const map: Record<string, { label: string; color: string }> = {
    in_progress: { label: "LIVE",     color: colors.live },
    completed:   { label: "DONE",     color: colors.success },
    scheduled:   { label: "UPCOMING", color: colors.mutedForeground },
  };
  return map[status] ?? { label: status.toUpperCase(), color: colors.mutedForeground };
}

// ─── Schedule moto card ───────────────────────────────────────────────────────

function ScheduleMotoCard({ moto, colors, isEnduro }: { moto: ScheduleMoto; colors: ReturnType<typeof useColors>; isEnduro?: boolean }) {
  const mine   = moto.isAnyFamilyMemberInMoto;
  const live   = moto.status === "in_progress";
  const isPrac = moto.type === "practice";
  const chip   = chipFor(moto.status, colors);

  const badgeBg = live ? colors.live + "20" : mine ? colors.primary + "18" : colors.muted;
  const badgeFg = live ? colors.live   : mine ? colors.accentText        : colors.mutedForeground;

  const myBestLap = isPrac && moto.practiceLaps
    ? Math.min(...moto.practiceLaps.filter(l => (l.lapTimeMs ?? 0) > 0).map(l => l.lapTimeMs!)) || null
    : null;
  const myRank = moto.practiceLeaderboard?.find(e => e.isMe)?.rank ?? null;

  return (
    <View style={{
      marginHorizontal: 16, marginBottom: 6, borderRadius: 10,
      backgroundColor: colors.cardOverlay,
      borderWidth: live ? 2 : (mine ? 2 : 2),
      ...(live ? { borderColor: colors.live } : mine ? { borderColor: colors.primary } : colors.glassEdge),
      padding: 12,
      flexDirection: "row", alignItems: "center", gap: 10,
    }}><GlassBlur />
      <View style={{ width: 44, height: 44, borderRadius: 10, backgroundColor: badgeBg, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ fontSize: 9, fontWeight: "700", color: badgeFg, fontFamily: "Roboto_700Bold", textTransform: "uppercase", letterSpacing: 0.3 }}>
          {isPrac ? "PRAC" : isEnduro ? "TEST" : "RACE"}
        </Text>
        <Text style={{ fontSize: 16, fontWeight: "800", color: badgeFg, fontFamily: "Roboto_700Bold", lineHeight: 18 }}>
          #{moto.motoNumber}
        </Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 14, fontWeight: "600", color: colors.foreground, fontFamily: "Roboto_700Bold" }}>{moto.name}</Text>
        {moto.raceClass && (
          <Text style={{ fontSize: 12, color: colors.mutedForeground, fontFamily: "Roboto_400Regular", marginTop: 1 }}>{moto.raceClass}</Text>
        )}
        {!isPrac && !isEnduro && moto.familyGates.length > 0 && (
          <View style={{ marginTop: 3, gap: 1 }}>
            {moto.familyGates.map(g => (
              <Text key={g.gate} style={{ fontSize: 12, fontFamily: "Roboto_700Bold", color: live ? colors.live : colors.accentText }}>
                Gate #{g.gate}{moto.familyGates.length > 1 ? ` · ${g.riderName}` : ""}
              </Text>
            ))}
          </View>
        )}
        {!isPrac && !isEnduro && mine && moto.familyGates.length === 0 && moto.status === "scheduled" && (
          <Text style={{ fontSize: 12, color: colors.accentText, fontFamily: "Roboto_500Medium", marginTop: 2 }}>Gate draw pending</Text>
        )}
        {mine && isEnduro && (
          <Text style={{ fontSize: 12, fontFamily: "Roboto_700Bold", color: live ? colors.live : colors.accentText, marginTop: 2 }}>
            ★ Your test
          </Text>
        )}
        {isPrac && mine && (myBestLap != null || myRank != null) && (
          <View style={{ flexDirection: "row", gap: 10, marginTop: 3 }}>
            {myBestLap != null && (
              <Text style={{ fontSize: 12, fontFamily: "Roboto_500Medium", color: colors.mutedForeground }}>
                Best: <Text style={{ color: colors.accentText, fontFamily: "Roboto_700Bold" }}>{fmtLap(myBestLap)}</Text>
              </Text>
            )}
            {myRank != null && (
              <Text style={{ fontSize: 12, fontFamily: "Roboto_500Medium", color: colors.mutedForeground }}>
                Rank: <Text style={{ color: colors.foreground, fontFamily: "Roboto_700Bold" }}>P{myRank}</Text>/{moto.practiceLeaderboard?.length}
              </Text>
            )}
          </View>
        )}
        {moto.scheduledTime && moto.status === "scheduled" && (
          <Text style={{ fontSize: 11, color: colors.mutedForeground, fontFamily: "Roboto_400Regular", marginTop: 2 }}>{moto.scheduledTime}</Text>
        )}
      </View>
      <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: colors.tint(chip.color, "22") }}>
        <Text style={{ fontSize: 10, fontWeight: "700", fontFamily: "Roboto_700Bold", color: chip.color }}>
          {live ? "🔴 " : ""}{chip.label}
        </Text>
      </View>
    </View>
  );
}

// ─── Race day section ─────────────────────────────────────────────────────────

function RaceDaySection({ event, colors }: { event: ScheduleEvent; colors: ReturnType<typeof useColors> }) {
  const isEnduro   = event.raceStyle === "enduro";
  const myClasses  = [...new Set(event.registrations.map(r => r.raceClass).filter(Boolean))];
  const myRiders   = [...new Set(event.registrations.map(r => r.riderName))];
  const raceMotos  = event.motos.filter(m => m.type !== "practice");
  const scheduled  = raceMotos.filter(m => m.status === "scheduled");
  const nextMyMoto = scheduled.find(m => m.isAnyFamilyMemberInMoto) ?? null;
  const racesAway  = nextMyMoto ? scheduled.findIndex(m => m.motoId === nextMyMoto.motoId) : -1;
  const inProgress = raceMotos.find(m => m.status === "in_progress") ?? null;

  // Enduro: per-class start times for registered classes that have a configured time
  const enduroStartTimes = isEnduro
    ? event.registrations
        .filter(r => r.raceClass && (event.classStartTimes[r.raceClass] ?? null))
        .map(r => ({ riderName: r.riderName, raceClass: r.raceClass!, startTime: event.classStartTimes[r.raceClass!]! }))
    : [];

  return (
    <>
      <View style={{ marginHorizontal: 16, marginBottom: 8, borderRadius: 14, overflow: "hidden", borderWidth: 2, borderColor: colors.tint(colors.live, "55"), backgroundColor: colors.card }}>
        <View style={{ padding: 14, backgroundColor: colors.tint(colors.live, "12") }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", marginBottom: 8 }}>
            <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: colors.live, flexDirection: "row", alignItems: "center", gap: 4 }}>
              <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: colors.liveForeground }} />
              <Text style={{ fontSize: 10, fontWeight: "700", color: colors.liveForeground, fontFamily: "Roboto_700Bold", letterSpacing: 0.5 }}>RACE DAY</Text>
            </View>
          </View>
          <Text style={{ fontSize: 16, fontWeight: "800", color: colors.foreground, fontFamily: "Roboto_700Bold" }}>{event.eventName}</Text>
          <Text style={{ fontSize: 12, color: colors.mutedForeground, fontFamily: "Roboto_400Regular", marginTop: 2 }}>
            {[event.eventLocation, event.eventState].filter(Boolean).join(", ")}
            {event.eventDate ? `  ·  ${fmtDate(event.eventDate)}` : ""}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
            {myRiders.map(name => (
              <View key={name} style={{ flexDirection: "row", alignItems: "center", gap: 4, ...colors.tintFill(colors.primary, "18"), paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}>
                <Feather name="user" size={10} color={colors.onMark} />
                <Text style={{ fontSize: 12, fontWeight: "600", color: colors.accentText, fontFamily: "Roboto_700Bold" }}>{name}</Text>
              </View>
            ))}
            {myClasses.map(cls => (
              <View key={cls} style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: colors.muted }}>
                <Text style={{ fontSize: 12, color: colors.mutedForeground, fontFamily: "Roboto_500Medium" }}>{cls}</Text>
              </View>
            ))}
          </View>
        </View>
        {inProgress && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: colors.tint(colors.live, "18"), borderTopWidth: 2, borderTopColor: colors.outline }}>
            <Feather name="radio" size={13} color={colors.live} />
            <Text style={{ fontSize: 12, fontWeight: "700", color: colors.live, fontFamily: "Roboto_700Bold", flex: 1 }}>
              NOW: Race #{inProgress.motoNumber} · {inProgress.name}
            </Text>
          </View>
        )}
        {!isEnduro && nextMyMoto && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 10, ...colors.tintFill(colors.primary, "14"), borderTopWidth: 2, borderTopColor: colors.outline }}>
            <Feather name="alert-circle" size={13} color={colors.accentText} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 12, fontWeight: "700", color: colors.accentText, fontFamily: "Roboto_700Bold" }}>
                {racesAway === 0 ? `YOU'RE ON DECK — Race #${nextMyMoto.motoNumber}` : `UP NEXT — Race #${nextMyMoto.motoNumber}`}
                {nextMyMoto.familyGates.length > 0 ? `  ·  Gate #${nextMyMoto.familyGates.map(g => g.gate).join(", #")}` : ""}
              </Text>
              {racesAway > 0 && (
                <Text style={{ fontSize: 11, color: colors.mutedForeground, fontFamily: "Roboto_400Regular", marginTop: 1 }}>
                  {racesAway} {racesAway === 1 ? "race" : "races"} until you're up
                </Text>
              )}
            </View>
          </View>
        )}
        {isEnduro && enduroStartTimes.length > 0 && (
          <View style={{ paddingHorizontal: 14, paddingVertical: 10, ...colors.tintFill(colors.primary, "14"), borderTopWidth: 2, borderTopColor: colors.outline }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 }}>
              <Feather name="clock" size={13} color={colors.accentText} />
              <Text style={{ fontSize: 11, fontWeight: "700", color: colors.accentText, fontFamily: "Roboto_700Bold", textTransform: "uppercase", letterSpacing: 0.5 }}>
                Test Class Schedule
              </Text>
            </View>
            {enduroStartTimes.map(cs => (
              <View key={cs.raceClass} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 2 }}>
                <Text style={{ fontSize: 12, color: colors.foreground, fontFamily: "Roboto_500Medium" }}>{cs.raceClass}</Text>
                <Text style={{ fontSize: 13, fontWeight: "700", color: colors.accentText, fontFamily: "Roboto_700Bold" }}>{fmtStartTime(cs.startTime)}</Text>
              </View>
            ))}
          </View>
        )}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 }}>
        <Feather name="list" size={13} color={colors.onGroundMuted} />
        <Text style={{ fontSize: 11, fontWeight: "700", color: colors.onGroundMuted, fontFamily: "Roboto_700Bold", textTransform: "uppercase", letterSpacing: 0.8 }}>Race Schedule</Text>
        {scheduled.length > 0 && (
          <Text style={{ marginLeft: "auto", fontSize: 12, color: colors.onGroundMuted, fontFamily: "Roboto_400Regular" }}>
            {scheduled.length} remaining
          </Text>
        )}
      </View>
      {event.motos.length === 0 ? (
        <View style={{ alignItems: "center", paddingTop: 24, paddingHorizontal: 32, gap: 6 }}>
          <Feather name="clock" size={28} color={colors.onGroundMuted} />
          <Text style={{ fontSize: 14, color: colors.onGroundMuted, fontFamily: "Roboto_400Regular", textAlign: "center" }}>
            Schedule not yet posted — pull to refresh.
          </Text>
        </View>
      ) : (
        event.motos.map(moto => <ScheduleMotoCard key={moto.motoId} moto={moto} colors={colors} isEnduro={isEnduro} />)
      )}
    </>
  );
}

// ─── Upcoming card ────────────────────────────────────────────────────────────

function UpcomingCard({ event, colors, isRegistered }: { event: PublicEvent; colors: ReturnType<typeof useColors>; isRegistered?: boolean }) {
  const router = useRouter();
  return (
    <Pressable accessibilityRole="button"
      onPress={() => router.push(`/event/${event.eventId}` as any)}
      style={({ pressed }) => ({
        marginHorizontal: 16, marginBottom: 10, borderRadius: 14,
        borderWidth: isRegistered ? 2 : 2,
        ...(isRegistered ? { borderColor: colors.primary } : colors.glassEdge),
        backgroundColor: colors.cardOverlay, padding: 14, opacity: pressed ? 0.78 : 1,
      })}
    ><GlassBlur />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text style={{ flex: 1, fontSize: 15, fontWeight: "700", color: colors.foreground, fontFamily: "Roboto_700Bold" }} numberOfLines={1}>{event.name}</Text>
        {isRegistered && (
          <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, ...colors.tintFill(colors.primary, "20") }}>
            <Text style={{ fontSize: 10, fontWeight: "700", color: colors.onMark, fontFamily: "Roboto_700Bold", letterSpacing: 0.3 }}>REGISTERED</Text>
          </View>
        )}
      </View>
      <Text style={{ fontSize: 12, color: colors.mutedForeground, fontFamily: "Roboto_400Regular", marginTop: 2 }}>
        {fmtDate(event.date)} · {[event.location, event.state].filter(Boolean).join(", ")}
      </Text>
      {event.clubName ? (
        <Text style={{ fontSize: 12, color: colors.mutedForeground, fontFamily: "Roboto_400Regular", marginTop: 1 }}>{event.clubName}</Text>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 8 }}>
        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success }} />
        <Text style={{ fontSize: 12, color: colors.success, fontFamily: "Roboto_700Bold" }}>Registration Open</Text>
      </View>
    </Pressable>
  );
}

function EmptyState({ icon, title, text, colors }: { icon: string; title: string; text: string; colors: ReturnType<typeof useColors> }) {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 40, gap: 10, marginTop: 32 }}>
      <Feather name={icon as any} size={40} color={colors.onGroundMuted} />
      <Text style={{ fontSize: 16, fontWeight: "700", color: colors.onGround, fontFamily: "Roboto_700Bold", textAlign: "center" }}>{title}</Text>
      <Text style={{ fontSize: 14, color: colors.onGroundMuted, fontFamily: "Roboto_400Regular", textAlign: "center", lineHeight: 20 }}>{text}</Text>
    </View>
  );
}

// ─── History card (in History tab) ───────────────────────────────────────────

function HistoryCard({ event, colors, onPress }: { event: EventHistory; colors: ReturnType<typeof useColors>; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        marginHorizontal: 16, marginBottom: 10, borderRadius: 14,
        borderWidth: 2, ...colors.glassEdge,
        backgroundColor: colors.cardOverlay, overflow: "hidden", opacity: pressed ? 0.75 : 1,
      })}
    ><GlassBlur />
      <View style={{ padding: 14, borderBottomWidth: 2, borderBottomColor: colors.outline, flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" }}>
        <View style={{ flex: 1, gap: 2 }}>
          {event.riderName ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 2 }}>
              <Feather name="user" size={10} color={colors.accentText} />
              <Text style={{ fontSize: 11, fontWeight: "600", color: colors.accentText, fontFamily: "Roboto_700Bold" }}>{event.riderName}</Text>
            </View>
          ) : null}
          <Text style={{ fontSize: 14, fontWeight: "700", color: colors.foreground, fontFamily: "Roboto_700Bold" }}>{event.eventName}</Text>
          <Text style={{ fontSize: 12, color: colors.mutedForeground, fontFamily: "Roboto_400Regular" }}>
            {fmtDate(event.eventDate)} · {event.eventLocation ?? event.eventState} · {event.raceClass}
          </Text>
        </View>
        <View style={{ alignItems: "flex-end", gap: 4 }}>
          {event.bestPosition != null && (
            <View style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: colors.primary }}>
              <Text style={{ fontSize: 12, fontWeight: "700", color: "#fff", fontFamily: "Roboto_700Bold" }}>P{event.bestPosition}</Text>
            </View>
          )}
          {event.totalPoints > 0 && (
            <Text style={{ fontSize: 11, color: colors.mutedForeground, fontFamily: "Roboto_500Medium" }}>{event.totalPoints} pts</Text>
          )}
        </View>
      </View>
      {event.motos.map(moto => (
        <View key={moto.motoId} style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 9, borderBottomWidth: 2, borderBottomColor: colors.outline }}>
          <Text style={{ flex: 1, fontSize: 13, color: colors.foreground, fontFamily: "Roboto_500Medium" }}>{moto.motoName}</Text>
          {moto.totalTime && <Text style={{ fontSize: 12, color: colors.mutedForeground, fontFamily: "Roboto_400Regular", marginRight: 8 }}>{moto.totalTime}</Text>}
          {moto.points != null && moto.points > 0 && <Text style={{ fontSize: 12, color: colors.mutedForeground, fontFamily: "Roboto_400Regular", marginRight: 8 }}>{moto.points}pts</Text>}
          {moto.dnf || moto.dns ? (
            <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: colors.muted }}>
              <Text style={{ fontSize: 11, fontWeight: "600", color: colors.mutedForeground, fontFamily: "Roboto_700Bold" }}>{moto.dnf ? "DNF" : "DNS"}</Text>
            </View>
          ) : moto.position != null ? (
            <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: colors.primary }}>
              <Text style={{ fontSize: 11, fontWeight: "700", color: "#fff", fontFamily: "Roboto_700Bold" }}>P{moto.position}</Text>
            </View>
          ) : null}
        </View>
      ))}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 4, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: colors.tint(colors.muted, "40") }}>
        <Feather name="clock" size={11} color={colors.mutedForeground} />
        <Text style={{ fontSize: 11, color: colors.mutedForeground, fontFamily: "Roboto_400Regular" }}>Tap for lap times</Text>
        <Feather name="chevron-right" size={11} color={colors.mutedForeground} />
      </View>
    </Pressable>
  );
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function MyRacesScreen() {
  const colors  = useColors();
  const insets  = useSafeAreaInsets();
  const router  = useRouter();
  const { isAuthenticated, isLoading: authLoading, activeProfiles, riderFetch } = useRiderAuth();

  const [activeFilter, setActiveFilter]     = useState<FilterTab>("today");
  const [schedule, setSchedule]             = useState<{ familyRiderIds: number[]; events: ScheduleEvent[] } | null>(null);
  const [publicEvents, setPublicEvents]     = useState<PublicEvent[]>([]);
  const [history, setHistory]               = useState<EventHistory[]>([]);
  const [loading, setLoading]               = useState(false);
  const [refreshing, setRefreshing]         = useState(false);
  const [error, setError]                   = useState<string | null>(null);
  const [nearMeState, setNearMeState]       = useState<string | null>(null);
  const [locationLoading, setLocationLoading] = useState(false);

  // View stack for stat-box drill-down
  const [viewStack, setViewStack] = useState<ViewState[]>([]);
  const currentView = viewStack.length > 0 ? viewStack[viewStack.length - 1] : null;

  const pushView = useCallback((v: ViewState) => setViewStack(prev => [...prev, v]), []);
  const popView  = useCallback(() => setViewStack(prev => prev.slice(0, -1)), []);

  const primaryProfile = activeProfiles[0] ?? null;
  const isMultiProfile = activeProfiles.length > 1;

  // Aggregated stats across all active profiles
  const combinedEventsRaced = activeProfiles.reduce((n, p) => n + p.eventsRaced, 0);
  const combinedTotalPoints = activeProfiles.reduce((n, p) => n + p.totalPoints, 0);
  const combinedBestPosition = activeProfiles.reduce<number | null>((best, p) => {
    if (p.bestPosition == null) return best;
    if (best == null) return p.bestPosition;
    return Math.min(best, p.bestPosition);
  }, null);

  // Stable key for the set of active profiles — drives data reload
  const activeProfileKey = activeProfiles.map(p => p.id).join(",");

  // Lightweight schedule-only refresh — used for background polling during race day
  const loadScheduleOnly = useCallback(async () => {
    if (!primaryProfile) return;
    try {
      const res = await riderFetch(`/api/rider/profiles/${primaryProfile.id}/schedule`);
      if (res.ok) setSchedule(await res.json());
    } catch { /* silently ignore polling errors */ }
  }, [activeProfileKey, riderFetch]);

  const loadAll = useCallback(async () => {
    if (!primaryProfile) return;
    setError(null);
    setLoading(true);
    try {
      // Schedule uses first active profile (server returns all family riders already)
      // History fetched per active profile so multi-rider results are shown separately
      const requests: Promise<Response>[] = [
        riderFetch(`/api/rider/profiles/${primaryProfile.id}/schedule`),
        riderFetch(`/api/public/upcoming`),
        ...activeProfiles.map(p => riderFetch(`/api/rider/profiles/${p.id}/history`)),
      ];
      const [schedRes, pubRes, ...histResponses] = await Promise.all(requests);

      if (schedRes.ok) setSchedule(await schedRes.json());
      if (pubRes.ok) setPublicEvents(await pubRes.json());

      const allHistory: EventHistory[] = [];
      for (let i = 0; i < histResponses.length; i++) {
        if (!histResponses[i].ok) continue;
        const h = await histResponses[i].json();
        const prof = activeProfiles[i];
        const riderName = prof ? `${prof.firstName} ${prof.lastName}` : "";
        for (const event of (h.history ?? [])) {
          allHistory.push(isMultiProfile ? { ...event, riderName } : event);
        }
      }
      // Sort newest first
      allHistory.sort((a, b) => new Date(b.eventDate).getTime() - new Date(a.eventDate).getTime());
      setHistory(allHistory);
    } catch {
      setError("Couldn't load your racing data. Pull to refresh.");
    } finally {
      setLoading(false);
    }
  }, [activeProfileKey, riderFetch]);

  useEffect(() => {
    if (isAuthenticated && primaryProfile) void loadAll();
  }, [isAuthenticated, activeProfileKey]);

  // Poll schedule every 15 s while there are live race-day events
  const hasLiveRaceDay = (schedule?.events ?? []).some(e => e.status === "race_day");
  useEffect(() => {
    if (!hasLiveRaceDay || !primaryProfile) return;
    const timer = setInterval(() => { void loadScheduleOnly(); }, 15_000);
    return () => clearInterval(timer);
  }, [hasLiveRaceDay, loadScheduleOnly]);

  useEffect(() => {
    if (activeFilter !== "near_me" || nearMeState) return;
    (async () => {
      setLocationLoading(true);
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted") { setLocationLoading(false); return; }
        const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        const [geo] = await Location.reverseGeocodeAsync({ latitude: loc.coords.latitude, longitude: loc.coords.longitude });
        if (geo?.region) setNearMeState(geo.region);
      } catch { /* silently fail */ }
      finally { setLocationLoading(false); }
    })();
  }, [activeFilter]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadAll();
    setRefreshing(false);
  }, [loadAll]);

  const todayStr = new Date().toISOString().substring(0, 10);
  const raceDay  = schedule?.events.filter(e => {
    if (e.status !== "race_day") return false;
    const dateStr = e.eventDate ? String(e.eventDate).substring(0, 10) : "";
    const endStr  = e.eventEndDate ? String(e.eventEndDate).substring(0, 10) : dateStr;
    return endStr >= todayStr;
  }) ?? [];
  const registeredEventIds = new Set(schedule?.events.map(e => e.eventId) ?? []);
  const allOpenEvents = publicEvents.filter(e => e.status === "registration_open");
  const upcoming = allOpenEvents.filter(e => {
    if (!registeredEventIds.has(e.eventId)) return false;
    const dateStr = e.date ? String(e.date).substring(0, 10) : "";
    const endStr  = e.endDate ? String(e.endDate).substring(0, 10) : dateStr;
    return endStr >= todayStr;
  });
  const nearMeEvents = nearMeState ? allOpenEvents.filter(e => e.state === nearMeState) : allOpenEvents;

  const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.ground },
    header:    { paddingTop: brandBarTop(insets.top), paddingHorizontal: 20, paddingBottom: 10, borderBottomWidth: 2, borderBottomColor: colors.outline },
    statsRow:  { flexDirection: "row", gap: 6, marginTop: 12, marginHorizontal: -10 },
    filterBar: { flexDirection: "row", paddingHorizontal: 10, paddingVertical: 8, gap: 6, borderBottomWidth: 2, borderBottomColor: colors.outline },
    footer:    { height: insets.bottom + 86 },
  });

  if (authLoading) {
    return <View style={[styles.container, { flex: 1, alignItems: "center", justifyContent: "center" }]}><ActivityIndicator color={colors.onGround} /></View>;
  }

  if (!isAuthenticated) {
    return (
      <View style={[styles.container, { flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 8 }]}>
        <Feather name="award" size={48} color={colors.onGroundMuted} />
        <Text style={{ fontSize: 18, fontWeight: "700", color: colors.onGround, fontFamily: "Roboto_700Bold", textAlign: "center" }}>Your racing lives here</Text>
        <Text style={{ fontSize: 14, color: colors.onGroundMuted, fontFamily: "Roboto_400Regular", textAlign: "center", lineHeight: 20 }}>
          Sign in to see your race schedule, practice laps, and results.
        </Text>
        <Pressable accessibilityRole="button" style={{ marginTop: 12, backgroundColor: colors.primary, paddingHorizontal: 28, paddingVertical: 12, borderRadius: 999 }} onPress={() => router.push("/(tabs)/profile")}>
          <Text style={{ color: "#fff", fontSize: 15, fontWeight: "700", fontFamily: "Roboto_700Bold" }}>Sign In</Text>
        </Pressable>
      </View>
    );
  }

  if (!primaryProfile) {
    return (
      <View style={[styles.container, { flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 8 }]}>
        <Feather name="user-x" size={40} color={colors.onGroundMuted} />
        <Text style={{ fontSize: 18, fontWeight: "700", color: colors.onGround, fontFamily: "Roboto_700Bold", textAlign: "center" }}>No rider profile linked</Text>
        <Text style={{ fontSize: 14, color: colors.onGroundMuted, fontFamily: "Roboto_400Regular", textAlign: "center", lineHeight: 20 }}>
          Register for an event using this email address to link your rider profile.
        </Text>
      </View>
    );
  }

  // ── Stat box tap handlers ──────────────────────────────────────────────────

  function handleTapEvents() {
    pushView({ type: "events" });
  }

  function handleTapPoints() {
    pushView({ type: "points" });
  }

  function handleTapBestFinish() {
    // Find the event where any active rider achieved their combined best position
    const bestPos = combinedBestPosition;
    if (bestPos == null || history.length === 0) {
      pushView({ type: "events" }); // fallback to list
      return;
    }
    const sorted = [...history].sort((a, b) => {
      const aDate = new Date(a.eventDate ?? 0).getTime();
      const bDate = new Date(b.eventDate ?? 0).getTime();
      return bDate - aDate; // most recent first
    });
    const best = sorted.find(e => e.bestPosition === bestPos);
    if (best) pushView({ type: "event_detail", event: best });
    else      pushView({ type: "events" });
  }

  // ── Sub-screen rendering ───────────────────────────────────────────────────

  if (currentView) {
    if (currentView.type === "events") {
      return (
        <View style={styles.container}>
          <DirtBackground />
          <EventsListScreen
            events={history}
            onSelectEvent={ev => pushView({ type: "event_detail", event: ev })}
            onBack={popView}
            colors={colors}
            insets={insets}
          />
        </View>
      );
    }

    if (currentView.type === "event_detail") {
      return (
        <View style={styles.container}>
          <DirtBackground />
          <EventDetailScreen
            event={currentView.event}
            onBack={popView}
            colors={colors}
            insets={insets}
          />
        </View>
      );
    }

    if (currentView.type === "points") {
      return (
        <View style={styles.container}>
          <DirtBackground />
          <PointsScreen
            events={history}
            totalPoints={combinedTotalPoints}
            onBack={popView}
            pushView={pushView}
            riderFetch={riderFetch}
            riderIds={activeProfiles.map(p => p.id)}
            colors={colors}
            insets={insets}
          />
        </View>
      );
    }

    if (currentView.type === "series_standings") {
      return (
        <View style={styles.container}>
          <DirtBackground />
          <SeriesStandingsScreen
            seriesId={currentView.seriesId}
            seriesName={currentView.seriesName}
            riderClass={currentView.riderClass}
            riderPosition={currentView.riderPosition}
            riderPoints={currentView.riderPoints}
            riderIds={currentView.riderIds}
            onBack={popView}
            colors={colors}
            insets={insets}
            riderFetch={riderFetch}
          />
        </View>
      );
    }
  }

  // ── Main screen ─────────────────────────────────────────────────────────────

  function renderContent() {
    if (loading && !refreshing) {
      return <View style={{ marginTop: 60, alignItems: "center" }}><ActivityIndicator color={colors.onGround} /></View>;
    }
    if (error) {
      return <EmptyState icon="alert-circle" title="Couldn't load data" text={error} colors={colors} />;
    }
    switch (activeFilter) {
      case "today":
        return raceDay.length > 0 ? (
          <><View style={{ height: 12 }} />{raceDay.map(e => <RaceDaySection key={e.eventId} event={e} colors={colors} />)}</>
        ) : (
          <EmptyState icon="zap" title="No events today" text="You have no races scheduled for today. Check Upcoming for what's next." colors={colors} />
        );

      case "upcoming":
        return upcoming.length > 0 ? (
          <>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginHorizontal: 16, marginTop: 20, marginBottom: 8 }}>
              <Feather name="calendar" size={13} color={colors.onGroundAccent} />
              <Text style={{ fontSize: 11, fontWeight: "700", color: colors.onGroundAccent, fontFamily: "Roboto_700Bold", textTransform: "uppercase", letterSpacing: 1 }}>Upcoming Events</Text>
            </View>
            {upcoming.map(e => <UpcomingCard key={e.eventId} event={e} colors={colors} isRegistered={registeredEventIds.has(e.eventId)} />)}
          </>
        ) : (
          <EmptyState icon="calendar" title="Nothing upcoming" text="You're not registered for any upcoming events. Check Near Me to find races to enter." colors={colors} />
        );

      case "near_me":
        if (locationLoading) {
          return <View style={{ marginTop: 60, alignItems: "center", gap: 12 }}>
            <ActivityIndicator color={colors.onGround} />
            <Text style={{ fontSize: 13, color: colors.onGroundMuted, fontFamily: "Roboto_400Regular" }}>Finding your location…</Text>
          </View>;
        }
        return nearMeEvents.length > 0 ? (
          <>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginHorizontal: 16, marginTop: 20, marginBottom: 8 }}>
              <Feather name="map-pin" size={13} color={colors.onGroundAccent} />
              <Text style={{ fontSize: 11, fontWeight: "700", color: colors.onGroundAccent, fontFamily: "Roboto_700Bold", textTransform: "uppercase", letterSpacing: 1 }}>
                {nearMeState ? `Open in ${nearMeState}` : "Open Near You"}
              </Text>
            </View>
            {nearMeEvents.map(e => <UpcomingCard key={e.eventId} event={e} colors={colors} isRegistered={registeredEventIds.has(e.eventId)} />)}
          </>
        ) : (
          <EmptyState
            icon="map-pin"
            title={nearMeState ? `No open events in ${nearMeState}` : "No events near you"}
            text="There are no events open for registration in your area right now."
            colors={colors}
          />
        );

      case "history":
        return history.length > 0 ? (
          <>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginHorizontal: 16, marginTop: 20, marginBottom: 8 }}>
              <Feather name="award" size={13} color={colors.onGroundAccent} />
              <Text style={{ fontSize: 11, fontWeight: "700", color: colors.onGroundAccent, fontFamily: "Roboto_700Bold", textTransform: "uppercase", letterSpacing: 1 }}>Race History</Text>
            </View>
            {history.map(e => (
              <HistoryCard
                key={`${e.eventId}-${e.raceClass}`}
                event={e}
                colors={colors}
                onPress={() => pushView({ type: "event_detail", event: e })}
              />
            ))}
          </>
        ) : (
          <EmptyState icon="award" title="No race history" text="Your past race results will appear here once events are completed." colors={colors} />
        );
    }
  }

  return (
    <View style={styles.container}>
      <DirtBackground />
      {/* Header */}
      <View style={styles.header}>
        <BrandBar />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Text style={{ fontSize: 26, fontWeight: "800", color: colors.onGround, fontFamily: "Barlow_600SemiBold", letterSpacing: 0.5, textTransform: "uppercase" }}>
            My Racing
          </Text>
          {/* 18 squares of 6: a fixed length, so the strip always ends on a whole square */}
          <CheckerStrip color={colors.onGround} style={{ width: 108 }} />
        </View>

        {/* Tappable stat boxes */}
        <View style={styles.statsRow}>
          {/* Events */}
          <Pressable accessibilityRole="button"
            onPress={handleTapEvents}
            style={({ pressed }) => ({
              flex: 1, backgroundColor: colors.control, borderRadius: 10, padding: 12,
              alignItems: "center", opacity: pressed ? 0.7 : 1,
              borderWidth: 2, borderColor: colors.outline,
            })}
          >
            <Text style={{ fontSize: 20, fontWeight: "700", color: colors.onControl, fontFamily: "Roboto_700Bold" }}>
              {combinedEventsRaced}
            </Text>
            <Text style={{ fontSize: 10, color: colors.onControlMuted, fontFamily: "Roboto_500Medium", marginTop: 2, textTransform: "uppercase", letterSpacing: 0.5 }}>
              Events
            </Text>
            <Feather name="chevron-right" size={11} color={colors.onControlMuted} style={{ position: "absolute", right: 8, top: "50%", marginTop: -6 }} />
          </Pressable>

          {/* Points */}
          <Pressable accessibilityRole="button"
            onPress={handleTapPoints}
            style={({ pressed }) => ({
              flex: 1, backgroundColor: colors.control, borderRadius: 10, padding: 12,
              alignItems: "center", opacity: pressed ? 0.7 : 1,
              borderWidth: 2, borderColor: colors.outline,
            })}
          >
            <Text style={{ fontSize: 20, fontWeight: "700", color: colors.onControl, fontFamily: "Roboto_700Bold" }}>
              {combinedTotalPoints}
            </Text>
            <Text style={{ fontSize: 10, color: colors.onControlMuted, fontFamily: "Roboto_500Medium", marginTop: 2, textTransform: "uppercase", letterSpacing: 0.5 }}>
              Points
            </Text>
            <Feather name="chevron-right" size={11} color={colors.onControlMuted} style={{ position: "absolute", right: 8, top: "50%", marginTop: -6 }} />
          </Pressable>

          {/* Best Finish */}
          <Pressable accessibilityRole="button"
            onPress={handleTapBestFinish}
            style={({ pressed }) => ({
              flex: 1, backgroundColor: colors.control, borderRadius: 10, padding: 12,
              alignItems: "center", opacity: pressed ? 0.7 : 1,
              borderWidth: 2, borderColor: colors.outline,
            })}
          >
            <Text style={{ fontSize: 20, fontWeight: "700", color: colors.onControl, fontFamily: "Roboto_700Bold" }}>
              {combinedBestPosition != null ? `P${combinedBestPosition}` : "—"}
            </Text>
            <Text style={{ fontSize: 10, color: colors.onControlMuted, fontFamily: "Roboto_500Medium", marginTop: 2, textTransform: "uppercase", letterSpacing: 0.5 }}>
              Best Finish
            </Text>
            <Feather name="chevron-right" size={11} color={colors.onControlMuted} style={{ position: "absolute", right: 8, top: "50%", marginTop: -6 }} />
          </Pressable>
        </View>
      </View>

      {/* Filter tab bar */}
      <View style={styles.filterBar}>
        {FILTER_TABS.map(tab => {
          const active = activeFilter === tab.key;
          return (
            <Pressable accessibilityRole="button" accessibilityState={{ selected: active }}
              key={tab.key}
              style={{ flex: 1, flexDirection: "column", alignItems: "center", justifyContent: "center", paddingVertical: 7, borderRadius: 6, borderWidth: 2, backgroundColor: active ? colors.primary : colors.control, borderColor: active ? colors.primary : colors.outline }}
              onPress={() => setActiveFilter(tab.key)}
            >
              <Feather name={tab.icon as any} size={11} color={active ? "#fff" : colors.onControlMuted} />
              <Text style={{ fontSize: 10, fontWeight: "700", fontFamily: "Roboto_700Bold", color: active ? "#fff" : colors.onControlMuted, lineHeight: 14, marginTop: 2, textAlign: "center" }}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Content */}
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.onGround} />}
      >
        <View style={{ paddingTop: 4 }}>
          {renderContent()}
        </View>
        <View style={styles.footer} />
      </ScrollView>
    </View>
  );
}
