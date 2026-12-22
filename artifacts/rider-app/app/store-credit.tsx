import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PressableDim } from "@/components/PressableDim";
import { useRiderAuth } from "@/context/AuthContext";
import { useBottomSpace } from "@/hooks/useBottomSpace";
import { useColors } from "@/hooks/useColors";
import { webUrl } from "@/lib/apiBase";
import { NETWORK_ERROR_MESSAGE } from "@/lib/friendlyErrors";
import { openInApp } from "@/lib/inAppBrowser";
import { goBack } from "@/lib/navigation";
import { creditAmount, storeCreditAgreement } from "@/lib/storeCredit";

type CreditState = "added" | "on_the_way" | "needs_ok" | "needs_info";
interface RiderCredits {
  riderId: number;
  name: string;
  isMinor: boolean;
  consent: "yes" | "no" | null;
  missing: string[];
  credits: { eventId: number; eventName: string; eventDate: string; amount: number; state: CreditState }[];
}
interface StoreCredits { enabled: boolean; amount: number; riders: RiderCredits[] }

const STATE_LABEL: Record<CreditState, string> = { added: "Sent to the store", on_the_way: "On its way", needs_ok: "Needs your OK", needs_info: "Profile incomplete" };
const day = (ymd: string) => new Date(`${ymd}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/** Rocky Mountain ATV/MC credits for racing, and each rider's OK to share the details the store needs. */
export default function StoreCreditScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const bottomSpace = useBottomSpace();
  const router = useRouter();
  const { riderFetch } = useRiderAuth();
  const [data, setData] = useState<StoreCredits | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [agreed, setAgreed] = useState<Record<number, boolean>>({});
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await riderFetch("/api/rider/store-credits");
      const body = await r.json().catch(() => null);
      if (!r.ok) throw new Error(body?.error ?? "Your credits couldn't be loaded.");
      setData(body);
    } catch (e) {
      setError(e instanceof Error && e.message && !/network|fetch/i.test(e.message) ? e.message : NETWORK_ERROR_MESSAGE);
    }
  }, [riderFetch]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const answer = async (rider: RiderCredits, choice: "yes" | "no") => {
    setBusyId(rider.riderId);
    try {
      const r = await riderFetch(`/api/rider/store-credits/${rider.riderId}/consent`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ choice, asGuardian: rider.isMinor && choice === "yes" }),
      });
      const body = await r.json().catch(() => null);
      if (!r.ok) { Alert.alert("Couldn't save your answer", body?.error ?? "Try again in a moment."); return; }
      setData(body);
      setAgreed((a) => ({ ...a, [rider.riderId]: false }));
    } catch {
      Alert.alert("Couldn't save your answer", NETWORK_ERROR_MESSAGE);
    } finally {
      setBusyId(null);
    }
  };

  const s = StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    top: { paddingTop: insets.top + 10, paddingHorizontal: 16, paddingBottom: 8 },
    back: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", minHeight: 44 },
    backText: { fontSize: 15, color: colors.primaryText, fontFamily: "Roboto_600SemiBold" },
    title: { fontSize: 26, color: colors.foreground, fontFamily: "Roboto_700Bold", marginTop: 4 },
    sub: { fontSize: 15, lineHeight: 21, color: colors.mutedForeground, fontFamily: "Roboto_400Regular", marginTop: 4 },
    card: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, marginBottom: 16, overflow: "hidden" },
    pad: { padding: 16, gap: 14 },
    name: { fontSize: 18, color: colors.foreground, fontFamily: "Roboto_700Bold" },
    body: { fontSize: 15, lineHeight: 21, color: colors.foreground, fontFamily: "Roboto_400Regular" },
    small: { fontSize: 13, lineHeight: 19, color: colors.mutedForeground, fontFamily: "Roboto_400Regular" },
    link: { color: colors.primaryText, textDecorationLine: "underline", fontFamily: "Roboto_600SemiBold" },
    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.border },
    btn: { minHeight: 48, borderRadius: 24, paddingHorizontal: 22, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8, backgroundColor: colors.primary },
    btnText: { color: "#fff", fontSize: 15, fontFamily: "Roboto_700Bold" },
  });

  const card = (r: RiderCredits) => {
    const waiting = r.credits.filter((c) => c.state === "needs_ok").reduce((sum, c) => sum + c.amount, 0);
    const busy = busyId === r.riderId;
    const ticked = !!agreed[r.riderId];
    return (
      <View key={r.riderId} style={s.card}>
        <View style={s.pad}>
          <Text style={s.name}>{r.name}</Text>
          {r.consent !== "yes" ? (
            <>
              <Text style={s.body}>
                {waiting > 0 ? `${creditAmount(waiting)} is waiting.` : `Every event ${r.name} races earns ${creditAmount(data!.amount)}.`} The store needs a few details to add it.
              </Text>
              <Pressable onPress={() => setAgreed((a) => ({ ...a, [r.riderId]: !ticked }))} accessibilityRole="checkbox" accessibilityState={{ checked: ticked }}
                style={{ flexDirection: "row", gap: 12, minHeight: 44 }}>
                <Feather name={ticked ? "check-square" : "square"} size={22} color={ticked ? colors.primaryText : colors.mutedForeground} />
                <Text style={[s.small, { flex: 1, color: colors.foreground }]}>{storeCreditAgreement(r.name, r.isMinor)}</Text>
              </Pressable>
              <Text style={[s.small, s.link]} onPress={() => void openInApp(webUrl("/privacy"))} accessibilityRole="link">Privacy policy</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                <Pressable disabled={!ticked || busy} onPress={() => void answer(r, "yes")} accessibilityRole="button" style={[s.btn, (!ticked || busy) && { opacity: 0.5 }]}>
                  <Text style={s.btnText}>Get my credit</Text>
                </Pressable>
                {r.consent === null ? (
                  <Pressable disabled={busy} onPress={() => void answer(r, "no")} accessibilityRole="button" style={[s.btn, { backgroundColor: "transparent" }]}>
                    <Text style={[s.btnText, { color: colors.foreground }]}>No thanks</Text>
                  </Pressable>
                ) : null}
              </View>
            </>
          ) : r.missing.length > 0 ? (
            <Text style={s.body}>
              The store also needs: {r.missing.join(", ").toLowerCase()}. Add it by editing this rider on your Profile tab.
            </Text>
          ) : r.credits.length === 0 ? <Text style={s.small}>No credits yet. They show up here after each race.</Text> : null}
        </View>
        {r.credits.map((c) => (
          <View key={c.eventId} style={s.row}>
            <View style={{ flex: 1 }}>
              <Text style={[s.body, { fontFamily: "Roboto_600SemiBold" }]}>{c.eventName}</Text>
              <Text style={s.small}>{day(c.eventDate)}</Text>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <Text style={[s.body, { fontFamily: "Roboto_700Bold" }]}>{creditAmount(c.amount)}</Text>
              <Text style={s.small}>{STATE_LABEL[c.state]}</Text>
            </View>
          </View>
        ))}
        {r.consent === "yes" ? (
          <View style={[s.row, { flexWrap: "wrap" }]}>
            <Text style={[s.small, { flex: 1 }]}>You agreed to share these details with the store.</Text>
            <Text style={[s.small, s.link, { paddingVertical: 8 }]} onPress={busy ? undefined : () => void answer(r, "no")} accessibilityRole="button">Stop sharing</Text>
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <View style={s.screen}>
      <View style={s.top}>
        <PressableDim style={s.back} onPress={() => goBack(router)} accessibilityRole="button">
          <Feather name="chevron-left" size={20} color={colors.primaryText} />
          <Text style={s.backText}>Back</Text>
        </PressableDim>
        <Text style={s.title}>Store credit</Text>
        <Text style={s.sub}>Race, and Rocky Mountain ATV/MC gives you credit to spend.</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: bottomSpace + 24 }}>
        {error ? (
          <View style={[s.card, s.pad]}>
            <Text style={s.body}>{error}</Text>
            <Text style={[s.body, s.link]} onPress={() => void load()} accessibilityRole="button">Try again</Text>
          </View>
        ) : !data ? <ActivityIndicator style={{ marginVertical: 40 }} color={colors.mutedForeground} />
          : !data.enabled ? <View style={[s.card, s.pad]}><Text style={s.body}>Store credits aren't available right now.</Text></View>
          : data.riders.length === 0 ? <View style={[s.card, s.pad]}><Text style={s.body}>Every event you race earns {creditAmount(data.amount)}. Register for a race and your credit shows up here.</Text></View>
          : data.riders.map(card)}
        {data?.enabled ? (
          <Pressable onPress={() => void openInApp(webUrl("/api/public/store?from=store_credit"))} accessibilityRole="link" style={({ pressed }) => [s.btn, { minHeight: 54, borderRadius: 27, opacity: pressed ? 0.85 : 1 }]}>
            <Text style={s.btnText}>Shop Rocky Mountain ATV/MC</Text>
            <Feather name="external-link" size={16} color="#fff" />
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}
