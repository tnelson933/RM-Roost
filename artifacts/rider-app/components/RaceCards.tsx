import { Feather } from "@expo/vector-icons";
import { RiderAvatar } from "@/components/RiderPhoto";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { GlassBlur } from "@/components/GlassBlur";
import { PressableScale } from "@/components/PressableScale";
import { PositionBadge, podiumColor } from "@/components/RaceStats";
import { useColors } from "@/hooks/useColors";
import { displayDate } from "@/lib/format";

type FeatherName = React.ComponentProps<typeof Feather>["name"];

/** Red calendar block: month over day, like a race poster. */
export function DateBlock({ iso, size = 52 }: { iso: string | null | undefined; size?: number }) {
  const colors = useColors();
  const d = iso ? displayDate(iso) : null;
  return (
    <View style={{ width: size, height: size + 4, borderRadius: 10, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontSize: size * 0.2, color: colors.onMark, fontFamily: "Roboto_700Bold", letterSpacing: 1.2 }}>
        {d ? d.toLocaleDateString("en-US", { month: "short" }).toUpperCase() : "TBD"}
      </Text>
      <Text style={{ fontSize: size * 0.44, color: colors.onMark, fontFamily: "Roboto_700Bold", lineHeight: size * 0.52 }}>
        {d ? d.getDate() : "–"}
      </Text>
    </View>
  );
}

/** Small icon + text chip used for date, class and place on race cards. */
export function MetaChip({ icon, label, accent }: { icon: FeatherName; label: string; accent?: boolean }) {
  const colors = useColors();
  return (
    <View style={{
      flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 999, paddingVertical: 3, paddingHorizontal: 8,
      backgroundColor: accent ? colors.chipStrong : colors.chip,
    }}>
      <Feather name={icon} size={10} color={colors.onChip} />
      <Text style={{ fontSize: 11, color: colors.onChip, fontFamily: "Roboto_700Bold" }} numberOfLines={1}>{label}</Text>
    </View>
  );
}

function shortDate(iso: string | null | undefined): string {
  return iso ? displayDate(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "";
}

/**
 * A finished race: podium-coloured edge stripe, position badge, event name,
 * date/class/place chips, per-moto finishes and points.
 */
export function ResultCard({
  position, dnf, kicker, kickerAvatarUrl, title, dateIso, raceClass, place, points, motos, onPress, footer, official,
}: {
  position: number | null | undefined;
  dnf?: boolean;
  kicker?: string | null;
  /** Headshot shown beside the kicker (feed items for followed riders). */
  kickerAvatarUrl?: string | null;
  title: string;
  dateIso?: string | null;
  raceClass?: string | null;
  place?: string | null;
  points?: number | null;
  motos?: { position: number | null | undefined; dnf?: boolean; dns?: boolean }[];
  onPress?: () => void;
  footer?: React.ReactNode;
  /** Results finalized by the organizer; undefined hides the label. */
  official?: boolean;
}) {
  const colors = useColors();
  const edge = podiumColor(position) ?? (position != null ? colors.primary : colors.border);
  return (
    <PressableScale
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      style={{
        marginHorizontal: 16, marginBottom: 10, borderRadius: 14, backgroundColor: colors.cardOverlay,
        ...colors.glassEdge, overflow: "hidden",
      }}
    >
      <GlassBlur />
      <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 4, backgroundColor: edge }} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14, paddingLeft: 16 }}>
        <View style={{ minWidth: 56, alignItems: "center" }}>
          {position != null || dnf
            ? <PositionBadge position={position} dnf={dnf} size="md" />
            : <Text style={{ fontSize: 16, color: colors.mutedForeground, fontFamily: "Roboto_700Bold" }}>—</Text>}
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <View>
            {kicker ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                {kickerAvatarUrl ? <RiderAvatar url={kickerAvatarUrl} name={kicker} size={18} /> : null}
                <Text style={{ flexShrink: 1, fontSize: 12, color: colors.accentText, fontFamily: "Barlow_600SemiBold", letterSpacing: 1, textTransform: "uppercase" }} numberOfLines={1}>{kicker}</Text>
              </View>
            ) : null}
            <Text style={{ fontSize: 15, color: colors.foreground, fontFamily: "Barlow_600SemiBold", letterSpacing: 0.3, textTransform: "uppercase" }} numberOfLines={1}>
              {title}
            </Text>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
            {dateIso ? <MetaChip icon="calendar" label={shortDate(dateIso)} /> : null}
            {raceClass ? <MetaChip icon="flag" label={raceClass} accent /> : null}
            {place ? <MetaChip icon="map-pin" label={place} /> : null}
          </View>
          {official != null ? (
            <Text style={{ fontSize: 12, fontFamily: "Barlow_600SemiBold", letterSpacing: 0.6, textTransform: "uppercase", color: official ? colors.mutedForeground : colors.warning }}>
              {official ? "Official results" : "Unofficial results"}
            </Text>
          ) : null}
          {motos && motos.length > 1 && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
              {motos.map((m, i) => (
                <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                  <Text style={{ fontSize: 10, color: colors.mutedForeground, fontFamily: "Roboto_700Bold" }}>M{i + 1}</Text>
                  <PositionBadge position={m.position} dnf={m.dnf} dns={m.dns} size="sm" />
                </View>
              ))}
            </View>
          )}
        </View>
        {points != null && points > 0 ? (
          <View style={{ alignItems: "center", minWidth: 40 }}>
            <Text style={{ fontSize: 22, color: colors.foreground, fontFamily: "Barlow_600SemiBold" }}>{points}</Text>
            <Text style={{ fontSize: 9, color: colors.mutedForeground, fontFamily: "Roboto_700Bold", letterSpacing: 1 }}>PTS</Text>
          </View>
        ) : onPress ? (
          <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
        ) : null}
      </View>
      {footer}
    </PressableScale>
  );
}

export type EventCardStatus = "live" | "open" | null;

/**
 * An upcoming or browsable race: date block, name, place/club chips, class chips
 * and a LIVE / OPEN / REGISTERED status.
 */
export function EventCard({
  title, dateIso, dateLabel, place, club, classes, status, registered, onPress,
}: {
  title: string;
  dateIso?: string | null;
  dateLabel?: string | null;
  place?: string | null;
  club?: string | null;
  classes?: string[];
  status?: EventCardStatus;
  registered?: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const live = status === "live";
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      style={{
        marginHorizontal: 16, marginBottom: 10, borderRadius: 14, backgroundColor: colors.cardOverlay,
        ...colors.glassEdge,
        // Live or entered: a colored rim, as on the My Races schedule cards.
        ...(live ? { borderWidth: 2, borderColor: colors.live } : registered ? { borderWidth: 2, borderColor: colors.primary } : null),
        padding: 12, flexDirection: "row", gap: 12, alignItems: "center",
      }}
    >
      <GlassBlur />
      <DateBlock iso={dateIso} />
      <View style={{ flex: 1, gap: 5 }}>
        <View style={{ flexDirection: "row", gap: 5, flexWrap: "wrap" }}>
          {live && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: colors.live }}>
              <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: colors.liveForeground }} />
              <Text style={{ fontSize: 9, color: colors.liveForeground, fontFamily: "Roboto_700Bold", letterSpacing: 0.8 }}>LIVE NOW</Text>
            </View>
          )}
          {status === "open" && (
            <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: colors.tint(colors.mutedForeground, "22") }}>
              <Text style={{ fontSize: 9, color: colors.mutedForeground, fontFamily: "Roboto_700Bold", letterSpacing: 0.8 }}>REGISTRATION OPEN</Text>
            </View>
          )}
          {registered && (
            <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: colors.primary, flexDirection: "row", alignItems: "center", gap: 3 }}>
              <Feather name="check" size={9} color={colors.onMark} />
              <Text style={{ fontSize: 9, color: colors.onMark, fontFamily: "Roboto_700Bold", letterSpacing: 0.8 }}>REGISTERED</Text>
            </View>
          )}
        </View>
        <Text style={{ fontSize: 15, color: colors.foreground, fontFamily: "Barlow_600SemiBold", letterSpacing: 0.3, textTransform: "uppercase" }} numberOfLines={2}>
          {title}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
          {dateLabel ? <MetaChip icon="calendar" label={dateLabel} /> : null}
          {place ? <MetaChip icon="map-pin" label={place} /> : null}
          {club ? <MetaChip icon="users" label={club} /> : null}
          {(classes ?? []).map(c => <MetaChip key={c} icon="flag" label={c} accent />)}
        </View>
      </View>
      <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
    </PressableScale>
  );
}

/**
 * Header for one rider's result at an event: date block, event name, chips, and
 * a stat strip with the best finish as a big podium badge.
 */
export function ResultHero({
  eventName, dateIso, place, raceClass, riderName, bestPosition, motoCount, points,
}: {
  eventName: string;
  dateIso?: string | null;
  place?: string | null;
  raceClass?: string | null;
  riderName?: string | null;
  bestPosition: number | null | undefined;
  motoCount: number;
  points?: number | null;
}) {
  const colors = useColors();
  return (
    <View style={{ borderRadius: 16, backgroundColor: colors.cardOverlay, ...colors.glassEdge }}>
      <GlassBlur />
      <View style={{ padding: 16, flexDirection: "row", gap: 14, alignItems: "center" }}>
        <DateBlock iso={dateIso} size={56} />
        <View style={{ flex: 1, gap: 6 }}>
          {riderName ? (
            <Text style={{ fontSize: 12, color: colors.accentText, fontFamily: "Barlow_600SemiBold", letterSpacing: 1, textTransform: "uppercase" }} numberOfLines={1}>{riderName}</Text>
          ) : null}
          <Text style={{ fontSize: 20, color: colors.foreground, fontFamily: "Barlow_600SemiBold", letterSpacing: 0.3, textTransform: "uppercase" }} numberOfLines={2}>
            {eventName}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
            {raceClass ? <MetaChip icon="flag" label={raceClass} accent /> : null}
            {place ? <MetaChip icon="map-pin" label={place} /> : null}
          </View>
        </View>
      </View>
      <View style={{ flexDirection: "row", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }}>
        <View style={{ flex: 1.3, alignItems: "center", paddingVertical: 14, gap: 6 }}>
          {bestPosition != null
            ? <PositionBadge position={bestPosition} size="lg" />
            : <Text style={{ fontSize: 26, color: colors.mutedForeground, fontFamily: "Roboto_700Bold" }}>—</Text>}
          <Text style={{ fontSize: 10, color: colors.mutedForeground, fontFamily: "Roboto_700Bold", letterSpacing: 1 }}>BEST FINISH</Text>
        </View>
        <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: colors.border }} />
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 2 }}>
          <Text style={{ fontSize: 28, color: colors.foreground, fontFamily: "Barlow_600SemiBold" }}>{motoCount}</Text>
          <Text style={{ fontSize: 10, color: colors.mutedForeground, fontFamily: "Roboto_700Bold", letterSpacing: 1 }}>{motoCount === 1 ? "MOTO" : "MOTOS"}</Text>
        </View>
        <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: colors.border }} />
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 2 }}>
          <Text style={{ fontSize: 28, color: points ? colors.accentText : colors.foreground, fontFamily: "Barlow_600SemiBold" }}>{points ?? 0}</Text>
          <Text style={{ fontSize: 10, color: colors.mutedForeground, fontFamily: "Roboto_700Bold", letterSpacing: 1 }}>POINTS</Text>
        </View>
      </View>
    </View>
  );
}
