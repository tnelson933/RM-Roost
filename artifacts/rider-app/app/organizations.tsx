import { useBottomSpace } from "@/hooks/useBottomSpace";
import { PressableDim } from "@/components/PressableDim";
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BrandBar, brandBarTop } from "@/components/BrandBar";
import { DirtBackground } from "@/components/DirtBackground";
import { GlassBlur } from "@/components/GlassBlur";
import { useColors } from "@/hooks/useColors";
import { useRiderAuth } from "@/context/AuthContext";
import { goBack } from "@/lib/navigation";
import { NETWORK_ERROR_MESSAGE } from "@/lib/friendlyErrors";

const ACCENT = "#B30000";

interface Organization {
  clubId: number;
  clubName: string;
  state: string;
  logoUrl: string | null;
  notificationsEnabled: boolean;
}

export default function OrganizationsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const bottomSpace = useBottomSpace();
  const router = useRouter();
  const { riderFetch } = useRiderAuth();

  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [toggling, setToggling] = useState<Set<number>>(new Set());

  const fetchOrganizations = useCallback(async () => {
    try {
      const res = await riderFetch("/api/rider/my-organizations");
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as any).error ?? `Couldn't load your clubs (error ${res.status}).`);
      }
      const data: Organization[] = await res.json();
      setOrganizations(data);
      setError(null);
    } catch (e: any) {
      setError(e instanceof TypeError ? NETWORK_ERROR_MESSAGE : e.message);
    }
  }, [riderFetch]);

  React.useEffect(() => {
    (async () => {
      setLoading(true);
      await fetchOrganizations();
      setLoading(false);
    })();
  }, [fetchOrganizations]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchOrganizations();
    setRefreshing(false);
  }, [fetchOrganizations]);

  const handleToggle = useCallback(
    async (clubId: number, newValue: boolean) => {
      setToggling((prev) => new Set(prev).add(clubId));
      setOrganizations((prev) =>
        prev.map((org) =>
          org.clubId === clubId ? { ...org, notificationsEnabled: newValue } : org,
        ),
      );
      try {
        const res = await riderFetch(`/api/rider/my-organizations/${clubId}/notifications`, {
          method: "PATCH",
          body: JSON.stringify({ enabled: newValue }),
        });
        if (!res.ok) {
          // Revert on failure
          setOrganizations((prev) =>
            prev.map((org) =>
              org.clubId === clubId ? { ...org, notificationsEnabled: !newValue } : org,
            ),
          );
          const body = await res.json().catch(() => null);
          Alert.alert("Notifications not changed", body?.error ?? `Try again (error ${res.status}).`);
        }
      } catch {
        // Revert on network error
        Alert.alert("Notifications not changed", NETWORK_ERROR_MESSAGE);
        setOrganizations((prev) =>
          prev.map((org) =>
            org.clubId === clubId ? { ...org, notificationsEnabled: !newValue } : org,
          ),
        );
      } finally {
        setToggling((prev) => {
          const next = new Set(prev);
          next.delete(clubId);
          return next;
        });
      }
    },
    [riderFetch],
  );

  const s = StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.ground },
    headerWrap: { paddingTop: brandBarTop(insets.top), paddingHorizontal: 20, paddingBottom: 12 },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      marginTop: 8,
    },
    backBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    headerTitle: {
      flex: 1,
      fontSize: 17,
      fontWeight: "700",
      color: colors.onGround,
      fontFamily: "Roboto_700Bold",
    },
    scroll: { flex: 1 },
    content: {
      paddingHorizontal: 16,
      paddingTop: 16,
      paddingBottom: bottomSpace,
      gap: 12,
    },
    description: {
      fontSize: 13,
      color: colors.onGroundMuted,
      fontFamily: "Roboto_400Regular",
      lineHeight: 18,
    },
    card: {
      backgroundColor: colors.cardOverlay,
      borderRadius: 14,
      borderWidth: 2,
      ...colors.glassEdge,
      overflow: "hidden",
    },
    orgRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 16,
      paddingVertical: 14,
      gap: 12,
    },
    divider: {
      height: 2,
      backgroundColor: colors.outline,
      marginLeft: 16,
    },
    iconBox: {
      width: 40,
      height: 40,
      borderRadius: 10,
      ...colors.tintFill(ACCENT, "15"),
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    },
    orgName: {
      fontSize: 15,
      fontWeight: "700",
      color: colors.foreground,
      fontFamily: "Roboto_700Bold",
    },
    orgState: {
      fontSize: 12,
      color: colors.mutedForeground,
      fontFamily: "Roboto_400Regular",
      marginTop: 1,
    },
    notifLabel: {
      fontSize: 12,
      color: colors.mutedForeground,
      fontFamily: "Roboto_400Regular",
    },
    emptyBox: {
      backgroundColor: colors.cardOverlay,
      borderRadius: 14,
      padding: 36,
      alignItems: "center",
      gap: 10,
      borderWidth: 2,
      ...colors.glassEdge,
    },
    emptyTitle: {
      fontSize: 16,
      fontWeight: "700",
      color: colors.foreground,
      fontFamily: "Roboto_700Bold",
    },
    emptyText: {
      fontSize: 13,
      color: colors.mutedForeground,
      fontFamily: "Roboto_400Regular",
      textAlign: "center",
      lineHeight: 18,
    },
  });

  return (
    <View style={s.root}>
      <DirtBackground />
      {/* Header */}
      <View style={s.headerWrap}>
        <BrandBar />
        <View style={s.header}>
          <Pressable
            onPress={() => goBack(router)}
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={({ pressed }) => [s.backBtn, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Feather name="arrow-left" size={18} color={colors.onMark} />
          </Pressable>
          <Text style={s.headerTitle}>My Race Organizations</Text>
        </View>
      </View>

      {loading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={colors.onGround} />
        </View>
      ) : (
        <ScrollView
          style={s.scroll}
          contentContainerStyle={s.content}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.onGround} />
          }
        >
          <Text style={s.description}>
            Every club you've ever raced with appears here. Toggle notifications to control whether that club can send you push alerts.
          </Text>

          {error ? (
            <View style={s.emptyBox}><GlassBlur />
              <Feather name="alert-circle" size={36} color={colors.mutedForeground} />
              <Text style={s.emptyTitle}>Couldn't load your clubs</Text>
              <Text style={s.emptyText}>{error}</Text>
              <PressableDim onPress={() => void handleRefresh()} hitSlop={10} style={{ paddingVertical: 8, paddingHorizontal: 14 }}>
                <Text style={{ fontSize: 15, color: colors.primaryText, fontFamily: "Roboto_600SemiBold" }}>Try again</Text>
              </PressableDim>
            </View>
          ) : organizations.length === 0 ? (
            <View style={s.emptyBox}><GlassBlur />
              <Feather name="flag" size={36} color={colors.mutedForeground} />
              <Text style={s.emptyTitle}>No clubs yet</Text>
              <Text style={s.emptyText}>
                Once you register for an event, that club will appear here so you can manage their notifications.
              </Text>
            </View>
          ) : (
            <View style={s.card}><GlassBlur />
              {organizations.map((org, idx) => (
                <React.Fragment key={org.clubId}>
                  {idx > 0 && <View style={s.divider} />}
                  <View style={s.orgRow}>
                    {/* Club icon */}
                    <View style={s.iconBox}>
                      <Feather name="flag" size={18} color={colors.onMark} />
                    </View>

                    {/* Club info */}
                    <View style={{ flex: 1 }}>
                      <Text style={s.orgName} numberOfLines={1}>
                        {org.clubName}
                      </Text>
                      <Text style={s.orgState}>{org.state}</Text>
                    </View>

                    {/* Notification toggle */}
                    <View style={{ alignItems: "flex-end", gap: 2 }}>
                      <Text style={s.notifLabel}>Notifications</Text>
                      {toggling.has(org.clubId) ? (
                        <ActivityIndicator size="small" color={colors.accentText} style={{ marginRight: 4 }} />
                      ) : (
                        <Switch
                          accessibilityLabel={`Notifications from ${org.clubName}`}
                          value={org.notificationsEnabled}
                          onValueChange={(v) => handleToggle(org.clubId, v)}
                          trackColor={{ false: colors.border, true: colors.primary + "90" }}
                          thumbColor={org.notificationsEnabled ? colors.primary : colors.mutedForeground}
                          ios_backgroundColor={colors.border}
                        />
                      )}
                    </View>
                  </View>
                </React.Fragment>
              ))}
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}
