import { Feather } from "@expo/vector-icons";
import { PressableDim } from "@/components/PressableDim";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BrandBar, brandBarTop } from "@/components/BrandBar";
import { DirtBackground } from "@/components/DirtBackground";
import { GlassBlur } from "@/components/GlassBlur";
import { setBlocked } from "@/components/ReportBlockSheet";
import { useRiderAuth } from "@/context/AuthContext";
import { useBottomSpace } from "@/hooks/useBottomSpace";
import { useColors } from "@/hooks/useColors";
import { NETWORK_ERROR_MESSAGE } from "@/lib/friendlyErrors";
import { goBack } from "@/lib/navigation";

interface BlockedRider { id: number; name: string }

/** Riders this account blocked (content safety), with Unblock. */
export default function BlockedRidersScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const bottomSpace = useBottomSpace();
  const router = useRouter();
  const { riderFetch } = useRiderAuth();
  const [riders, setRiders] = useState<BlockedRider[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await riderFetch("/api/rider/blocks");
      if (!r.ok) { setError(`Couldn't load blocked riders (error ${r.status}).`); return; }
      const list = (await r.json()).riders;
      setRiders(Array.isArray(list) ? list : []);
      setError(null);
    } catch {
      setError(NETWORK_ERROR_MESSAGE);
    }
  }, [riderFetch]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const unblock = async (rider: BlockedRider) => {
    setBusyId(rider.id);
    const msg = await setBlocked(riderFetch, rider.id, false);
    setBusyId(null);
    if (msg) { Alert.alert("Couldn't unblock", msg); return; }
    setRiders(list => (list ?? []).filter(r => r.id !== rider.id));
  };

  const s = styles(colors, bottomSpace);
  return (
    <View style={s.root}>
      <DirtBackground />
      <View style={[s.header, { paddingTop: brandBarTop(insets.top) }]}>
        <BrandBar />
        <View style={s.headerRow}>
          <Pressable onPress={() => goBack(router)} accessibilityRole="button" accessibilityLabel="Back" style={({ pressed }) => [s.backBtn, { opacity: pressed ? 0.6 : 1 }]}>
            <Feather name="arrow-left" size={18} color={colors.onMark} />
          </Pressable>
          <Text style={s.headerTitle}>Blocked riders</Text>
        </View>
      </View>
      <ScrollView contentContainerStyle={s.content}>
        <Text style={s.muted}>
          You don't see a blocked rider's photos, bio, live video or feed posts. They aren't told when you block or unblock them.
        </Text>
        {error ? (
          <View style={{ gap: 6, alignItems: "flex-start" }}>
            <Text style={s.muted}>{error}</Text>
            <PressableDim onPress={() => void load()} hitSlop={10} style={{ paddingVertical: 4 }}>
              <Text style={{ fontSize: 14, color: colors.onGroundAccent, fontFamily: "Roboto_700Bold" }}>Try again</Text>
            </PressableDim>
          </View>
        ) : null}
        {riders === null && !error ? <ActivityIndicator color={colors.onGroundAccent} style={{ marginTop: 24 }} /> : null}
        {riders?.length === 0 ? <Text style={[s.muted, { marginTop: 12 }]}>You haven't blocked anyone.</Text> : null}
        {riders?.map(r => (
          <View key={r.id} style={s.row}>
            <GlassBlur />
            <PressableDim style={{ flex: 1 }} onPress={() => router.push(`/racer/${r.id}` as any)} accessibilityRole="button">
              <Text style={s.name}>{r.name}</Text>
            </PressableDim>
            <Pressable onPress={() => { void unblock(r); }} disabled={busyId === r.id} accessibilityRole="button" accessibilityLabel={`Unblock ${r.name}`}
              style={({ pressed }) => [s.pill, { opacity: pressed || busyId === r.id ? 0.6 : 1 }]}>
              {busyId === r.id ? <ActivityIndicator size="small" color={colors.onControl} /> : <Text style={s.pillText}>Unblock</Text>}
            </Pressable>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = (colors: ReturnType<typeof useColors>, bottom: number) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.ground },
  // The same logo header as the tabs, with the back button and title under it on the photo.
  header: { paddingHorizontal: 20, paddingBottom: 12 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 8 },
  backBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  headerTitle: { flex: 1, fontSize: 17, color: colors.onGround, fontFamily: "Barlow_600SemiBold", textTransform: "uppercase", letterSpacing: 0.5 },
  content: { padding: 16, paddingBottom: bottom, gap: 10 },
  muted: { fontSize: 13, color: colors.onGroundMuted, fontFamily: "Roboto_400Regular", lineHeight: 18 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.cardOverlay, ...colors.glassEdge, borderRadius: 14, padding: 14 },
  name: { fontSize: 15, color: colors.foreground, fontFamily: "Roboto_500Medium" },
  pill: { backgroundColor: colors.controlInset, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7, minWidth: 84, alignItems: "center" },
  pillText: { fontSize: 13, color: colors.onControl, fontFamily: "Roboto_700Bold" },
});
