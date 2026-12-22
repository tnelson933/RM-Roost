import { useBottomSpace } from "@/hooks/useBottomSpace";
import { PressableScale } from "@/components/PressableScale";
import { BrandButton, BrandSheet, SheetActions } from "@/components/BrandSheet";
import { localDateString } from "@/lib/format";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAiConsent } from "@/context/AiConsentContext";
import { useRiderAuth } from "@/context/AuthContext";
import { BrandBar, brandBarTop } from "@/components/BrandBar";
import { DirtBackground } from "@/components/DirtBackground";
import { GlassBlur } from "@/components/GlassBlur";
import { useColors } from "@/hooks/useColors";
import { EmptyState } from "@/components/EmptyState";
import { NETWORK_ERROR_MESSAGE } from "@/lib/friendlyErrors";
import { webUrl } from "@/lib/apiBase";
import { goBack } from "@/lib/navigation";
import { openInApp } from "@/lib/inAppBrowser";
import { riderBikeLabel } from "@/lib/bike";
import { daysSinceService } from "@/lib/profileCard";

interface MaintenanceItem {
  id: number;
  riderId: number;
  itemKey: string;
  itemName: string;
  intervalDesc: string | null;
  intervalDays: number | null;
  lastServicedAt: string | null;
  notes: string | null;
  sortOrder: number;
  createdAt: string;
}

function getDaysSince(dateStr: string | null): number | null {
  if (!dateStr) return null;
  // Calendar days on this phone (a service logged this evening is "today", not "1d ago").
  const days = daysSinceService(dateStr, Date.now());
  return Number.isFinite(days) ? Math.max(0, days) : null;
}

function getStatus(item: MaintenanceItem): "overdue" | "due_soon" | "ok" | "unknown" {
  const days = getDaysSince(item.lastServicedAt);
  if (days === null || !item.intervalDays) return "unknown";
  if (days >= item.intervalDays) return "overdue";
  if (days >= item.intervalDays * 0.8) return "due_soon";
  return "ok";
}

function StatusBadge({ item }: { item: MaintenanceItem }) {
  const colors = useColors();
  const status = getStatus(item);
  const days = getDaysSince(item.lastServicedAt);

  const map = {
    overdue:  { color: colors.errorText, bg: colors.errorFill, label: "Overdue" },
    due_soon: { color: colors.warning, bg: colors.warningTint, label: "Due Soon" },
    ok:       { color: colors.success, bg: colors.successTint, label: "OK" },
    unknown:  { color: colors.mutedForeground, bg: colors.muted, label: "Not logged" },
  };

  const s = map[status];
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: s.bg }}>
        <Text style={{ fontSize: 10, fontWeight: "700", color: s.color, fontFamily: "Roboto_700Bold" }}>
          {s.label}
        </Text>
      </View>
      {days !== null && (
        <Text style={{ fontSize: 10, color: colors.mutedForeground, fontFamily: "Roboto_400Regular" }}>
          {days === 0 ? "Today" : `${days}d ago`}
        </Text>
      )}
    </View>
  );
}

export default function MaintenanceScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const bottomSpace = useBottomSpace();
  const colors = useColors();
  const { riderId: riderIdParam } = useLocalSearchParams<{ riderId: string }>();
  const riderId = parseInt(riderIdParam ?? "", 10);
  const { riderFetch, profiles, bikeInfoMap } = useRiderAuth();
  const { ensureAllowed } = useAiConsent();

  const profile = profiles.find(p => p.id === riderId);
  const bikeStr = riderBikeLabel(profile);

  const [items, setItems] = useState<MaintenanceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [loggingKey, setLoggingKey] = useState<string | null>(null);

  // Log service bottom sheet state
  const [logSheetItem, setLogSheetItem] = useState<MaintenanceItem | null>(null);
  const [logSheetNotes, setLogSheetNotes] = useState("");
  const [logSheetSaving, setLogSheetSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await riderFetch(`/api/rider/maintenance/${riderId}`);
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setLoadError((d as any).error ?? `Couldn't load your maintenance schedule (error ${res.status}).`);
        return;
      }
      setItems(await res.json());
      setLoadError(null);
    } catch {
      setLoadError(NETWORK_ERROR_MESSAGE);
    }
  }, [riderFetch, riderId]);

  // Reload on every visit, so edits made in History show here (QA APP-PRO-X24).
  useFocusEffect(useCallback(() => {
    void load().finally(() => setLoading(false));
  }, [load]));

  async function handleRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function handleGenerate() {
    if (!(await ensureAllowed())) return;
    setGenerating(true);
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const bikeHours = bikeInfoMap[riderId]?.bikeHours;
    try {
      const res = await riderFetch(`/api/rider/maintenance/${riderId}/ai-generate`, {
        method: "POST",
        body: JSON.stringify({ bikeHours: bikeHours ? Number(bikeHours) : undefined }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        Alert.alert("Couldn't create schedule", (d as any).error ?? "Try again in a moment.");
        return;
      }
      const data: MaintenanceItem[] = await res.json();
      setItems(data);
      await load();
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      Alert.alert("Couldn't create schedule", NETWORK_ERROR_MESSAGE);
    } finally {
      setGenerating(false);
    }
  }

  function openLogSheet(item: MaintenanceItem) {
    setLogSheetNotes("");
    setLogSheetItem(item);
  }

  async function handleSaveLog() {
    if (!logSheetItem) return;
    setLogSheetSaving(true);
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const today = localDateString();
    // serviceNotes = what the user typed for this specific log entry (null if blank)
    // notes = the item's standing notes; only updated if user typed something
    const serviceNotes = logSheetNotes.trim() || null;
    try {
      const res = await riderFetch(`/api/rider/maintenance/${riderId}/${logSheetItem.itemKey}`, {
        method: "PUT",
        body: JSON.stringify({
          itemName: logSheetItem.itemName,
          intervalDesc: logSheetItem.intervalDesc,
          intervalDays: logSheetItem.intervalDays,
          lastServicedAt: today,
          notes: serviceNotes !== null ? serviceNotes : logSheetItem.notes,
          serviceNotes,
          sortOrder: logSheetItem.sortOrder,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        Alert.alert("Service not logged", (d as any).error ?? `Couldn't save this service (error ${res.status}).`);
        return;
      }
      const updated: MaintenanceItem = await res.json();
      setItems(prev => prev.map(i => i.itemKey === logSheetItem.itemKey ? updated : i));
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setLogSheetItem(null);
    } catch {
      Alert.alert("Service not logged", NETWORK_ERROR_MESSAGE);
    } finally {
      setLogSheetSaving(false);
    }
  }

  function handleShop(item: MaintenanceItem) {
    // The store's current search address, with the bike so results fit it (QA APP-PRO-X26).
    const part = item.itemName.replace(/\b(change|replace(ment)?|service|inspect(ion)?|check|adjust(ment)?|clean(ing)?)\b/gi, "").replace(/\s+/g, " ").trim();
    const q = `${part || item.itemName} ${bikeStr ?? ""}`.trim();
    const url = webUrl(`/api/public/store?from=maintenance&to=${encodeURIComponent(`/search/go?w=${encodeURIComponent(q)}`)}`);
    void openInApp(url);
  }

  async function handleDelete(item: MaintenanceItem) {
    Alert.alert(
      "Remove item?",
      `Remove "${item.itemName}" from your schedule?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove", style: "destructive",
          onPress: async () => {
            try {
              const res = await riderFetch(`/api/rider/maintenance/${riderId}/${item.itemKey}`, { method: "DELETE" });
              if (!res.ok) {
                const d = await res.json().catch(() => ({}));
                Alert.alert("Item not removed", (d as any).error ?? `Couldn't remove this item (error ${res.status}).`);
                return;
              }
              // Only drop the row once the server confirms the delete.
              setItems(prev => prev.filter(i => i.itemKey !== item.itemKey));
              await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            } catch {
              Alert.alert("Item not removed", NETWORK_ERROR_MESSAGE);
            }
          },
        },
      ],
    );
  }

  const overdueCount = items.filter(i => getStatus(i) === "overdue").length;
  const dueSoonCount = items.filter(i => getStatus(i) === "due_soon").length;

  const s = StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.ground },
    headerWrap: { paddingTop: brandBarTop(insets.top), paddingHorizontal: 20, paddingBottom: 12 },
    header: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 8 },
    backBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
    headerCenter: { flex: 1 },
    headerTitle: { fontSize: 17, fontWeight: "700", color: colors.onGround, fontFamily: "Roboto_700Bold" },
    headerSub: { fontSize: 12, color: colors.onGroundMuted, fontFamily: "Roboto_400Regular", marginTop: 1 },
    headerActions: { flexDirection: "row", alignItems: "center", gap: 8 },
    historyBtn: {
      width: 36, height: 36, borderRadius: 18, backgroundColor: colors.control,
      alignItems: "center", justifyContent: "center",
    },
    genBtn: {
      flexDirection: "row", alignItems: "center", gap: 6,
      paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999,
      backgroundColor: colors.primary,
    },
    genBtnText: { fontSize: 12, color: "#fff", fontFamily: "Roboto_700Bold" },
    scroll: { flex: 1 },
    content: { padding: 16, gap: 12, paddingBottom: bottomSpace },
    summaryRow: { flexDirection: "row", gap: 10 },
    summaryBox: { flex: 1, borderRadius: 14, padding: 14, alignItems: "center", gap: 4, borderWidth: 2 },
    summaryNum: { fontSize: 24, fontWeight: "800", fontFamily: "Barlow_600SemiBold" },
    summaryLabel: { fontSize: 10, fontWeight: "700", fontFamily: "Roboto_700Bold", textTransform: "uppercase", letterSpacing: 0.6 },
    emptyBox: {
      backgroundColor: colors.cardOverlay, borderRadius: 14, padding: 32,
      alignItems: "center", gap: 10, borderWidth: 2, ...colors.glassEdge,
    },
    emptyTitle: { fontSize: 16, fontWeight: "700", color: colors.foreground, fontFamily: "Roboto_700Bold" },
    emptyText: { fontSize: 13, color: colors.mutedForeground, fontFamily: "Roboto_400Regular", textAlign: "center", lineHeight: 19 },
    itemCard: {
      backgroundColor: colors.cardOverlay, borderRadius: 14,
      borderWidth: 2, ...colors.glassEdge, overflow: "hidden",
    },
    itemInner: { padding: 14, gap: 8 },
    itemTopRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 },
    itemName: { fontSize: 14, fontWeight: "700", color: colors.foreground, fontFamily: "Roboto_700Bold", flex: 1 },
    itemInterval: { fontSize: 12, color: colors.mutedForeground, fontFamily: "Roboto_400Regular" },
    itemNotes: { fontSize: 11, color: colors.mutedForeground, fontFamily: "Roboto_400Regular", fontStyle: "italic" },
    itemActions: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
    logBtn: {
      flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
      paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999,
      backgroundColor: colors.primary,
    },
    logBtnText: { fontSize: 12, color: "#fff", fontFamily: "Roboto_700Bold" },
    shopBtn: {
      flexDirection: "row", alignItems: "center", gap: 5,
      paddingHorizontal: 10, paddingVertical: 7, borderRadius: 999,
      backgroundColor: colors.muted, borderWidth: 2, borderColor: colors.outline,
    },
    shopBtnText: { fontSize: 12, color: colors.foreground, fontFamily: "Roboto_700Bold" },
    deleteBtn: { padding: 8, borderRadius: 999, backgroundColor: colors.muted },
    // Log sheet modal
    modalOverlay: {
      flex: 1, justifyContent: "flex-end",
      backgroundColor: "rgba(0,0,0,0.45)",
    },
    sheet: {
      backgroundColor: colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20,
      padding: 20, paddingBottom: insets.bottom + 20, gap: 16,
    },
    sheetHandle: {
      width: 36, height: 4, borderRadius: 2, backgroundColor: colors.border,
      alignSelf: "center", marginBottom: 4,
    },
    sheetTitle: { fontSize: 16, fontWeight: "700", color: colors.foreground, fontFamily: "Roboto_700Bold" },
    sheetItemName: { fontSize: 13, color: colors.mutedForeground, fontFamily: "Roboto_400Regular" },
    notesLabel: { fontSize: 12, fontWeight: "600", color: colors.foreground, fontFamily: "Roboto_700Bold" },
    notesInput: {
      backgroundColor: colors.field, borderWidth: 2, borderColor: colors.outline,
      borderRadius: 20, padding: 12, paddingHorizontal: 16, fontSize: 13, color: colors.fieldInk,
      fontFamily: "Roboto_400Regular", minHeight: 80, textAlignVertical: "top",
    },
    sheetBtns: { flexDirection: "row", gap: 10 },
    sheetCancel: {
      flex: 1, paddingVertical: 12, borderRadius: 999, alignItems: "center",
      backgroundColor: colors.muted,
    },
    sheetCancelText: { fontSize: 14, fontWeight: "600", color: colors.foreground, fontFamily: "Roboto_700Bold" },
    sheetSave: {
      flex: 1, paddingVertical: 12, borderRadius: 999, alignItems: "center",
      backgroundColor: colors.primary,
    },
    sheetSaveText: { fontSize: 14, fontWeight: "700", color: "#fff", fontFamily: "Roboto_700Bold" },
  });

  return (
    <View style={s.root}>
      <DirtBackground />
      <View style={s.headerWrap}>
        <BrandBar />
        <View style={s.header}>
          <PressableScale style={s.backBtn} onPress={() => goBack(router)} accessibilityRole="button" accessibilityLabel="Back">
            <Feather name="arrow-left" size={18} color={colors.onMark} />
          </PressableScale>
          <View style={s.headerCenter}>
            <Text style={s.headerTitle}>Maintenance</Text>
            {bikeStr ? (
              <Text style={s.headerSub}>{bikeStr}</Text>
            ) : (
              <Text style={s.headerSub}>{profile?.firstName} {profile?.lastName}</Text>
            )}
          </View>
          <View style={s.headerActions}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Service history"
              style={s.historyBtn}
              onPress={() => router.push(`/maintenance/history/${riderId}` as any)}
            >
              <Feather name="clock" size={18} color={colors.onControl} />
            </PressableScale>
            <Pressable
              style={({ pressed }) => [s.genBtn, { opacity: generating || !bikeStr ? 0.5 : pressed ? 0.85 : 1 }]}
              onPress={() => {
                if (items.length === 0) { void handleGenerate(); return; }
                // Refresh rebuilds the schedule, so ask first (QA APP-PRO-X25).
                Alert.alert("Refresh schedule?", "Rocky rebuilds the service intervals and tips for your bike. Your service dates are kept.", [
                  { text: "Cancel", style: "cancel" },
                  { text: "Refresh", onPress: () => void handleGenerate() },
                ]);
              }}
              disabled={generating || !bikeStr}
              accessibilityRole="button"
              accessibilityLabel={items.length > 0 ? "Refresh maintenance schedule" : "Generate a maintenance schedule"}
              accessibilityState={{ disabled: generating || !bikeStr, busy: generating }}
            >
              {generating ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <>
                  <Feather name="zap" size={13} color="#fff" />
                  <Text style={s.genBtnText}>{items.length > 0 ? "Refresh" : "AI Generate"}</Text>
                </>
              )}
            </Pressable>
          </View>
        </View>
      </View>

      {loading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={colors.onGround} />
        </View>
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled"
          style={s.scroll}
          contentContainerStyle={s.content}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.onGround} />}
        >
          {/* Disclaimer */}
          <View style={{ backgroundColor: colors.control, borderRadius: 10, padding: 12, borderWidth: 2, borderColor: colors.outline, flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
            <Feather name="info" size={13} color={colors.onControlMuted} style={{ marginTop: 1 }} />
            <Text style={{ flex: 1, fontSize: 11, color: colors.onControlMuted, fontFamily: "Roboto_400Regular", lineHeight: 16 }}>
              <Text style={{ fontFamily: "Roboto_700Bold" }}>Suggested intervals only.</Text>
              {" "}Maintenance recommendations are generated by AI and may not reflect exact manufacturer specifications. Always refer to your owner's manual and consult a qualified mechanic for safety-critical service.
            </Text>
          </View>

          {/* Summary */}
          {items.length > 0 && (
            <View style={s.summaryRow}>
              <View style={[s.summaryBox, { backgroundColor: overdueCount > 0 ? colors.errorFill : colors.card, borderColor: colors.outline }]}>
                <Text style={[s.summaryNum, { color: overdueCount > 0 ? colors.errorText : colors.mutedForeground }]}>{overdueCount}</Text>
                <Text style={[s.summaryLabel, { color: overdueCount > 0 ? colors.errorText : colors.mutedForeground }]}>Overdue</Text>
              </View>
              <View style={[s.summaryBox, { backgroundColor: dueSoonCount > 0 ? colors.warningTint : colors.card, borderColor: colors.outline }]}>
                <Text style={[s.summaryNum, { color: dueSoonCount > 0 ? colors.warning : colors.mutedForeground }]}>{dueSoonCount}</Text>
                <Text style={[s.summaryLabel, { color: dueSoonCount > 0 ? colors.warning : colors.mutedForeground }]}>Due Soon</Text>
              </View>
              <View style={[s.summaryBox, { backgroundColor: colors.cardOverlay, ...colors.glassEdge }]}><GlassBlur />
                <Text style={[s.summaryNum, { color: colors.accentText }]}>{items.length}</Text>
                <Text style={[s.summaryLabel, { color: colors.mutedForeground }]}>Total Items</Text>
              </View>
            </View>
          )}

          {/* Load error (kept separate from the genuinely empty schedule) */}
          {loadError && (
            <View style={s.emptyBox}><GlassBlur />
              <Feather name="wifi-off" size={36} color={colors.mutedForeground} />
              <Text style={s.emptyTitle}>Couldn't load your schedule</Text>
              <Text style={s.emptyText}>{loadError}</Text>
              <Pressable accessibilityRole="button" onPress={handleRefresh} style={({ pressed }) => ({ marginTop: 4, opacity: pressed ? 0.6 : 1 })}>
                <Text style={{ color: colors.accentText, fontFamily: "Roboto_700Bold", fontSize: 14 }}>Try again</Text>
              </Pressable>
            </View>
          )}

          {/* Empty state */}
          {items.length === 0 && !loadError && (
            // EmptyState's card variant brings its own side margin; the list already has it.
            <View style={{ marginHorizontal: -16, marginBottom: -24 }}>
              {bikeStr ? (
                <EmptyState
                  variant="card"
                  icon="tool"
                  title="No maintenance schedule"
                  message={`Build a maintenance schedule for your ${bikeStr}.`}
                  primary={{ label: generating ? "Generating…" : "Generate schedule", icon: "zap", onPress: () => { if (!generating) void handleGenerate(); } }}
                />
              ) : (
                <EmptyState
                  variant="card"
                  icon="tool"
                  title="No bike on file"
                  message="Add your bike's make and model, then build a maintenance schedule for it."
                  primary={{ label: "Add your bike", icon: "plus", onPress: () => router.push(`/rider/${riderId}` as any) }}
                />
              )}
            </View>
          )}

          {/* Items */}
          {items.map(item => {
            const status = getStatus(item);
            const leftBorderColor =
              status === "overdue" ? colors.errorText :
              status === "due_soon" ? "#D97706" :
              status === "ok" ? colors.success : colors.border;

            return (
              <View key={item.itemKey} style={[s.itemCard, { borderLeftWidth: 3, borderLeftColor: leftBorderColor }]}><GlassBlur />
                <View style={s.itemInner}>
                  <View style={s.itemTopRow}>
                    <Text style={s.itemName}>{item.itemName}</Text>
                    <StatusBadge item={item} />
                  </View>

                  {item.intervalDesc && (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                      <Feather name="clock" size={11} color={colors.mutedForeground} />
                      <Text style={s.itemInterval}>{item.intervalDesc}</Text>
                    </View>
                  )}

                  {item.lastServicedAt && (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                      <Feather name="check-circle" size={11} color={colors.mutedForeground} />
                      <Text style={s.itemInterval}>
                        Last serviced: {new Date(item.lastServicedAt + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                      </Text>
                    </View>
                  )}

                  {item.notes && <Text style={s.itemNotes}>{item.notes}</Text>}

                  <View style={s.itemActions}>
                    <PressableScale accessibilityRole="button"
                      style={[s.logBtn, loggingKey === item.itemKey && { opacity: 0.6 }]}
                      onPress={() => openLogSheet(item)}
                      disabled={loggingKey !== null}
                    >
                      <Feather name="check" size={13} color="#fff" />
                      <Text style={s.logBtnText}>Log Service Today</Text>
                    </PressableScale>

                    <PressableScale accessibilityRole="button"
                      style={s.shopBtn}
                      onPress={() => handleShop(item)}
                    >
                      <Feather name="shopping-bag" size={13} color={colors.foreground} />
                      <Text style={s.shopBtnText}>Shop</Text>
                    </PressableScale>

                    <PressableScale
                      style={s.deleteBtn}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${item.itemName}`}
                      onPress={() => handleDelete(item)}
                    >
                      <Feather name="trash-2" size={15} color={colors.errorText} />
                    </PressableScale>
                  </View>
                </View>
              </View>
            );
          })}

          {items.length > 0 && (
            <Text style={{ fontSize: 11, color: colors.onGroundMuted, fontFamily: "Roboto_400Regular", textAlign: "center", lineHeight: 17 }}>
              Schedule generated by AI based on manufacturer guidelines.{"\n"}Always consult your owner's manual.
            </Text>
          )}
        </ScrollView>
      )}

      {/* Log Service bottom sheet */}
      <BrandSheet visible={logSheetItem !== null} onClose={() => setLogSheetItem(null)} title="Log service today" subtitle={logSheetItem?.itemName} dismissable={!logSheetSaving}>
            <View style={{ gap: 6 }}>
              <Text style={s.notesLabel}>Notes (optional)</Text>
              <TextInput accessibilityLabel="Notes, optional"
                style={s.notesInput}
                placeholder="Oil type, brand, observations…"
                placeholderTextColor={colors.fieldHint}
                value={logSheetNotes}
                onChangeText={setLogSheetNotes}
                multiline
                numberOfLines={3}
                autoFocus
              />
            </View>
            <SheetActions>
              <BrandButton variant="secondary" label="Cancel" onPress={() => setLogSheetItem(null)} disabled={logSheetSaving} />
              <BrandButton label="Save" onPress={handleSaveLog} loading={logSheetSaving} />
            </SheetActions>
      </BrandSheet>
    </View>
  );
}
