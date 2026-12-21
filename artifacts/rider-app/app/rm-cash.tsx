import { Feather } from "@expo/vector-icons";
import { PressableScale } from "@/components/PressableScale";
import { PressableDim } from "@/components/PressableDim";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useRiderAuth } from "@/context/AuthContext";
import { RmCashIcon } from "@/components/RmCashIcon";
import { BrandBar, brandBarTop } from "@/components/BrandBar";
import { DirtBackground } from "@/components/DirtBackground";
import { GlassBlur } from "@/components/GlassBlur";
import { useColors } from "@/hooks/useColors";
import { goBack } from "@/lib/navigation";
import { openInApp } from "@/lib/inAppBrowser";

export default function RmCashScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isAuthenticated, riderFetch } = useRiderAuth();
  // null until the balance is known: a failed request must not read as "$0.00".
  const [balance, setBalance] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!isAuthenticated) { setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    riderFetch("/api/rider/rm-cash-balance")
      .then(r => (r.ok ? r.json() : null))
      .then((d: { balance: number } | null) => {
        if (!cancelled) setBalance(d != null && typeof d.balance === "number" ? d.balance : null);
      })
      .catch(() => { if (!cancelled) setBalance(null); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [isAuthenticated, riderFetch, attempt]);

  const s = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.ground },
    topBar: {
      paddingTop: brandBarTop(insets.top),
      paddingHorizontal: 20,
      paddingBottom: 12,
    },
    backBtn: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start" },
    backText: { fontSize: 15, color: colors.onGround, fontFamily: "Roboto_700Bold" },
    content: { flex: 1, paddingHorizontal: 16, paddingTop: 8 },
    iconCircle: {
      width: 64, height: 64, borderRadius: 32,
      backgroundColor: colors.cardOverlay,
      borderWidth: 2, ...colors.glassEdge,
      alignItems: "center", justifyContent: "center",
      alignSelf: "center", marginTop: 12, marginBottom: 12,
    },
    title: {
      fontSize: 22, fontWeight: "800", color: colors.onGround,
      fontFamily: "Barlow_600SemiBold", letterSpacing: 0.5, textTransform: "uppercase",
      textAlign: "center",
    },
    subtitle: {
      fontSize: 13, color: colors.onGroundMuted,
      fontFamily: "Roboto_400Regular", textAlign: "center", marginTop: 4, marginBottom: 20,
    },
    balanceCard: {
      borderRadius: 16,
      backgroundColor: colors.cardOverlay,
      borderWidth: 2,
      ...colors.glassEdge,
      paddingVertical: 28,
      paddingHorizontal: 16,
      alignItems: "center",
      marginBottom: 24,
    },
    balanceLabel: {
      fontSize: 11, fontWeight: "700", color: colors.mutedForeground,
      fontFamily: "Roboto_700Bold", letterSpacing: 1, textTransform: "uppercase", marginBottom: 6,
    },
    balanceAmount: {
      fontSize: 52, fontWeight: "800", color: colors.rmCash,
      fontFamily: "Barlow_600SemiBold", letterSpacing: -1,
    },
    sectionRow: {
      flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 10,
    },
    sectionTitle: {
      fontSize: 11, fontWeight: "700", color: colors.onGroundMuted,
      fontFamily: "Roboto_700Bold", textTransform: "uppercase", letterSpacing: 0.8,
    },
    emptyCard: {
      borderRadius: 14, backgroundColor: colors.cardOverlay,
      borderWidth: 2, ...colors.glassEdge,
      paddingVertical: 40, paddingHorizontal: 24,
      alignItems: "center", gap: 10,
    },
    emptyText: {
      fontSize: 14, color: colors.mutedForeground,
      fontFamily: "Roboto_400Regular", textAlign: "center",
    },
    useBtn: {
      marginBottom: insets.bottom + 20,
      marginTop: 16,
      marginHorizontal: 16,
      backgroundColor: colors.primary,
      borderRadius: 999,
      paddingVertical: 16,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
    },
    useBtnText: {
      color: "#fff", fontSize: 16, fontWeight: "800",
      fontFamily: "Roboto_700Bold", letterSpacing: 0.4,
    },
  });

  return (
    <View style={s.container}>
      <DirtBackground />
      <View style={s.topBar}>
        <BrandBar />
        <PressableScale style={s.backBtn} onPress={() => goBack(router)}>
          <Feather name="chevron-left" size={20} color={colors.onGround} />
          <Text style={s.backText}>Back</Text>
        </PressableScale>
      </View>

      <ScrollView style={s.content} contentContainerStyle={{ paddingBottom: 16 }}>
        <View style={s.iconCircle}><GlassBlur />
          <RmCashIcon size={26} color={colors.rmCash} />
        </View>
        <Text style={s.title}>RM Cash</Text>
        <Text style={s.subtitle}>Your Rocky Mountain ATV/MC balance</Text>

        <View style={s.balanceCard}><GlassBlur />
          <Text style={s.balanceLabel}>Available Balance</Text>
          <Text style={s.balanceAmount}>
            {loading || balance == null ? "—" : `$${balance.toFixed(2)}`}
          </Text>
          {!loading && balance == null && isAuthenticated ? (
            <PressableDim onPress={() => setAttempt(a => a + 1)} accessibilityRole="button" hitSlop={8} style={{ marginTop: 8 }}>
              <Text style={{ fontSize: 13, color: colors.primaryText, fontFamily: "Roboto_600SemiBold", textAlign: "center" }}>
                Couldn't load your balance. Tap to try again.
              </Text>
            </PressableDim>
          ) : null}
        </View>

        <View style={s.sectionRow}>
          <Feather name="clock" size={13} color={colors.onGroundMuted} />
          <Text style={s.sectionTitle}>History</Text>
        </View>

        <View style={s.emptyCard}><GlassBlur />
          <Feather name="inbox" size={32} color={colors.mutedForeground} style={{ opacity: 0.4 }} />
          <Text style={s.emptyText}>
            History isn't available yet. Your current balance is shown above.
          </Text>
        </View>
      </ScrollView>

      <Pressable accessibilityRole="button"
        style={({ pressed }) => [s.useBtn, pressed && { opacity: 0.85 }]}
        onPress={() => void openInApp("https://www.rockymountainatvmc.com")}
      >
        <Text style={s.useBtnText}>Use your cash</Text>
        <Feather name="shopping-bag" size={16} color="#fff" />
      </Pressable>
    </View>
  );
}
