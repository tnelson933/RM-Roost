import { useBottomSpace } from "@/hooks/useBottomSpace";
import { PressableScale } from "@/components/PressableScale";
import { PressableDim } from "@/components/PressableDim";
import { API_BASE_URL } from "@/lib/apiBase";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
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
import { BottomTabBarHeightContext } from "expo-router/js-tabs";

import { DirtBikeIcon } from "@/components/DirtBikeIcon";
import { bikeChoiceProblem, NO_BIKE } from "@workspace/pricing/bikeLibrary";
import { BikePicker } from "@/components/BikePicker";
import { DirtBackground } from "@/components/DirtBackground";
import { GlassBlur } from "@/components/GlassBlur";
import { useColors } from "@/hooks/useColors";
import { useStoreOffer } from "@/hooks/useStoreOffer";
import { useAiConsent } from "@/context/AiConsentContext";
import { useRiderAuth } from "@/context/AuthContext";
import { useTheme, type ThemePreference } from "@/context/ThemeContext";
import { BrandBar, brandBarTop } from "@/components/BrandBar";
import { RiderCard } from "@/components/RiderCard";
import { NETWORK_ERROR_MESSAGE, postJson } from "@/lib/friendlyErrors";
import { openInApp } from "@/lib/inAppBrowser";
import { NoProfileLinked } from "@/components/NoProfileLinked";
import { appVersionLabel } from "@/lib/appVersion";
import { useSignupRefusal } from "@/lib/signupAge";
import { birthDateToStored, maskBirthDate } from "@/utils/birthDate";

const BASE_URL = API_BASE_URL;
const PRIVACY_URL = `${BASE_URL}/privacy`;

const ACCENT = "#B30000";

// ─── Auth form (shown when logged out) ──────────────────────────────────────

function AuthForm() {
  const colors = useColors();
  const { login, register } = useRiderAuth();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [birthDate, setBirthDate] = useState("");
  const { refused, noteRefusal } = useSignupRefusal();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const cantSubmit = !email.trim() || !password || (mode === "register" && (birthDate.length < 10 || !!refused));

  async function handleSubmit() {
    if (cantSubmit) return;
    setLoading(true);
    setError(null);
    try {
      if (mode === "login") {
        await login(email, password);
      } else {
        await register(email, password, birthDateToStored(birthDate));
      }
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e: any) {
      noteRefusal(e);
      setError(e.message);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setLoading(false);
    }
  }

  const s = StyleSheet.create({
    container: { padding: 24, gap: 12 },
    logo: {
      width: 52, height: 52, borderRadius: 14,
      backgroundColor: colors.primary,
      alignItems: "center", justifyContent: "center", marginBottom: 8,
    },
    title: { fontSize: 26, fontWeight: "800", color: colors.onGround, fontFamily: "Barlow_600SemiBold", letterSpacing: 0.5, textTransform: "uppercase" },
    subtitle: { fontSize: 14, color: colors.onGroundMuted, fontFamily: "Roboto_400Regular", marginBottom: 8 },
    inputWrapper: {
      flexDirection: "row", alignItems: "center",
      backgroundColor: colors.field, borderRadius: 999,
      paddingHorizontal: 16, borderWidth: 2, borderColor: colors.outline,
    },
    input: { flex: 1, paddingVertical: 14, fontSize: 16, color: colors.fieldInk, fontFamily: "Roboto_400Regular" },
    btn: { backgroundColor: colors.primary, paddingVertical: 14, borderRadius: 999, alignItems: "center", marginTop: 4 },
    btnDisabled: { opacity: 0.5 },
    btnText: { color: "#fff", fontWeight: "700", fontSize: 15, fontFamily: "Roboto_700Bold" },
    switchRow: { flexDirection: "row", justifyContent: "center", gap: 6, marginTop: 4 },
    switchText: { fontSize: 13, color: colors.onGroundMuted, fontFamily: "Roboto_400Regular" },
    switchLink: { fontSize: 13, color: colors.onGroundAccent, fontFamily: "Roboto_700Bold" },
    error: { backgroundColor: colors.errorFill, borderRadius: 6, padding: 12, fontSize: 13, color: colors.errorText, fontFamily: "Roboto_400Regular" },
  });

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={s.container} keyboardShouldPersistTaps="handled">
        <View style={s.logo}><Feather name="user" size={24} color="#fff" /></View>
        <Text style={s.title}>{mode === "login" ? "Rider Login" : "Create Account"}</Text>
        <Text style={s.subtitle}>
          {mode === "login" ? "Sign in to view your race history and profile." : "Create an account to track your races."}
        </Text>

        {(error || (mode === "register" && refused)) && <Text style={s.error}>{error ?? refused}</Text>}

        <View style={s.inputWrapper}>
          <Feather name="mail" size={16} color={colors.fieldHint} style={{ marginRight: 8 }} />
          <TextInput accessibilityLabel="Email address" autoComplete="email" textContentType="username"
            style={s.input} placeholder="Email address" placeholderTextColor={colors.fieldHint}
            value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoCorrect={false}
          />
        </View>

        <View style={s.inputWrapper}>
          <Feather name="lock" size={16} color={colors.fieldHint} style={{ marginRight: 8 }} />
          <TextInput accessibilityLabel="Password" autoComplete="current-password" textContentType="password"
            style={s.input} placeholder="Password" placeholderTextColor={colors.fieldHint}
            value={password} onChangeText={setPassword} secureTextEntry={!showPassword}
          />
          <PressableDim onPress={() => setShowPassword(v => !v)} hitSlop={10} accessibilityRole="button" accessibilityLabel={showPassword ? "Hide password" : "Show password"}>
            <Feather name={showPassword ? "eye-off" : "eye"} size={16} color={colors.fieldHint} />
          </PressableDim>
        </View>

        {mode === "register" && (
          <>
            <View style={s.inputWrapper}>
              <Feather name="calendar" size={16} color={colors.fieldHint} style={{ marginRight: 8 }} />
              <TextInput accessibilityLabel="Your date of birth, month day year"
                style={s.input} placeholder="Your date of birth (MM/DD/YYYY)" placeholderTextColor={colors.fieldHint}
                value={birthDate} onChangeText={v => { setBirthDate(maskBirthDate(v)); setError(null); }}
                keyboardType="number-pad" maxLength={10}
              />
            </View>
            <Text style={[s.switchText, { textAlign: "center" }]}>
              Enter your own birth date, not your child's. We only use it to check your age and don't save it.
            </Text>
          </>
        )}

        <PressableScale
          style={[s.btn, (loading || cantSubmit) && s.btnDisabled]}
          onPress={handleSubmit}
          disabled={loading || cantSubmit}
        >
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>{mode === "login" ? "Sign In" : "Create Account"}</Text>}
        </PressableScale>

        <View style={s.switchRow}>
          <Text style={s.switchText}>{mode === "login" ? "Don't have an account?" : "Already have an account?"}</Text>
          <PressableDim onPress={() => { setMode(mode === "login" ? "register" : "login"); setError(null); }}>
            <Text style={s.switchLink}>{mode === "login" ? "Sign up" : "Sign in"}</Text>
          </PressableDim>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

// ─── Profile list (shown when logged in) ────────────────────────────────────

function ProfileList() {
  const colors = useColors();
  const { preference: themePref, setPreference: setThemePref } = useTheme();
  const insets = useSafeAreaInsets();
  const tabBarHeight = React.useContext(BottomTabBarHeightContext) ?? 0;
  const bottomSpace = useBottomSpace();
  const router = useRouter();
  const {
    account, profiles, profilesStatus, activeProfiles, selectedProfileIds,
    setSelectedProfileIds, logout, refreshProfiles,
    bikeInfoMap, setBikeInfo, riderFetch,
    changePassword, enableBiometric, disableBiometric, biometricEnabled,
  } = useRiderAuth();
  const storeOffer = useStoreOffer();
  const [loggingOut, setLoggingOut] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [expandedGarageId, setExpandedGarageId] = useState<number | null>(null);
  const [showLinkHelp, setShowLinkHelp] = useState(false);
  const [garageEdit, setGarageEdit] = useState<{ rideExperience: string; bikeHours: string; raceTypes: string[] }>({ rideExperience: "", bikeHours: "", raceTypes: [] });
  const [garageSaving, setGarageSaving] = useState(false);
  const [showAddBike, setShowAddBike] = useState<number | null>(null);
  const [addBikeForm, setAddBikeForm] = useState(NO_BIKE);
  const [addBikeSaving, setAddBikeSaving] = useState(false);

  // Security / Change password state
  const [showSecurity, setShowSecurity] = useState(false);
  const [pwCurrent, setPwCurrent] = useState("");
  const [pwNew, setPwNew] = useState("");
  const [pwConfirm, setPwConfirm] = useState("");
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState(false);
  const [biometricHardware, setBiometricHardware] = useState(false);
  const [biometricType, setBiometricType] = useState<"face" | "fingerprint">("face");
  // Enabling biometric sign-in asks for the password once so it can be saved securely.
  const [bioSetupOpen, setBioSetupOpen] = useState(false);
  const [bioPassword, setBioPassword] = useState("");
  const [bioSaving, setBioSaving] = useState(false);
  const [bioError, setBioError] = useState<string | null>(null);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const { allowed: aiAllowed, ensureAllowed, turnOff } = useAiConsent();

  React.useEffect(() => {
    if (Platform.OS === "web") return;
    async function checkBio() {
      try {
        const LocalAuth = await import("expo-local-authentication");
        const hasHw = await LocalAuth.hasHardwareAsync();
        const enrolled = await LocalAuth.isEnrolledAsync();
        if (hasHw && enrolled) {
          setBiometricHardware(true);
          const types = await LocalAuth.supportedAuthenticationTypesAsync();
          const hasFace = types.includes(LocalAuth.AuthenticationType.FACIAL_RECOGNITION);
          setBiometricType(hasFace ? "face" : "fingerprint");
        }
      } catch { /* ignore */ }
    }
    void checkBio();
  }, []);

  async function handleChangePassword() {
    if (!pwCurrent || !pwNew || !pwConfirm) { setPwError("All fields are required"); return; }
    if (pwNew !== pwConfirm) { setPwError("New passwords don't match"); return; }
    if (pwNew.length < 8) { setPwError("New password must be at least 8 characters"); return; }
    setPwSaving(true);
    setPwError(null);
    try {
      await changePassword(pwCurrent, pwNew);
      setPwSuccess(true);
      setPwCurrent(""); setPwNew(""); setPwConfirm("");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setTimeout(() => { setPwSuccess(false); setShowSecurity(false); }, 2000);
    } catch (e: any) {
      setPwError(e.message ?? "Couldn't update your password");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setPwSaving(false);
    }
  }

  async function handleToggleBiometric() {
    if (biometricEnabled) {
      await disableBiometric();
      await Haptics.selectionAsync();
    } else {
      setBioError(null);
      setBioPassword("");
      setBioSetupOpen(v => !v);
    }
  }

  async function handleConfirmBiometric() {
    if (!bioPassword) { setBioError("Enter your password"); return; }
    setBioSaving(true);
    setBioError(null);
    try {
      await enableBiometric(bioPassword);
      setBioSetupOpen(false);
      setBioPassword("");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e: any) {
      setBioError(e.message ?? "Couldn't turn on biometric sign-in");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setBioSaving(false);
    }
  }

  function handleAiSetting() {
    if (!aiAllowed) { void ensureAllowed(); return; }
    const off = () => { turnOff().catch(() => Alert.alert("Couldn't turn it off", "Try again in a moment.")); };
    const prompt = "Nothing more is sent to Anthropic. Rocky, new training plans and new maintenance schedules will ask you first.";
    if (Platform.OS === "web") {
      if ((globalThis as Record<string, any>)["confirm"]?.(`Turn off Rocky's AI? ${prompt}`)) off();
      return;
    }
    Alert.alert("Turn off Rocky's AI?", prompt, [{ text: "Cancel", style: "cancel" }, { text: "Turn off", style: "destructive", onPress: off }]);
  }

  function handleOpenPrivacy() {
    void openInApp(PRIVACY_URL);
  }

  // Garage changes (add / pick / remove a bike): one at a time, and a failed one says so.
  const [bikeBusy, setBikeBusy] = useState(false);
  async function bikeRequest(path: string, options: RequestInit, failTitle: string): Promise<boolean> {
    if (bikeBusy) return false;
    setBikeBusy(true);
    try {
      const res = await riderFetch(path, options);
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `That didn't save (error ${res.status}). Try again.`);
      }
      await refreshProfiles();
      return true;
    } catch (e: any) {
      Alert.alert(failTitle, e instanceof TypeError ? NETWORK_ERROR_MESSAGE : (e?.message ?? "Try again."));
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      return false;
    } finally {
      setBikeBusy(false);
    }
  }

  async function submitDeletion() {
    if (!account) return;
    setDeletingAccount(true);
    try {
      await postJson(`${BASE_URL}/api/account-deletion-request`,
        { email: account.email, reason: "Requested in the RM Roost app" },
        "Couldn't send your deletion request");
    } catch (e: any) {
      setDeletingAccount(false);
      Alert.alert("Request not sent", e.message ?? "Couldn't send your deletion request");
      return;
    }
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const done = async () => {
      await disableBiometric();
      await logout();
      setDeletingAccount(false);
    };
    const message = "We received your request to delete your RM Roost account and its data. " +
      "We'll confirm by email when it's complete. You'll now be signed out.";
    if (Platform.OS === "web") {
      (globalThis as Record<string, any>)["alert"]?.(message);
      await done();
      return;
    }
    Alert.alert("Deletion requested", message, [{ text: "OK", onPress: () => { void done(); } }], { cancelable: false });
  }

  function handleDeleteAccount() {
    const prompt = "This permanently deletes your RM Roost account, rider profiles and race history. This can't be undone.";
    if (Platform.OS === "web") {
      if (!(globalThis as Record<string, any>)["confirm"]?.(`Delete your account? ${prompt}`)) return;
      void submitDeletion();
      return;
    }
    Alert.alert("Delete account?", prompt, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete Account", style: "destructive", onPress: () => { void submitDeletion(); } },
    ]);
  }

  const RACE_TYPES = ["Motocross", "Supercross", "Enduro", "Desert", "Cross Country", "Flat / Dirt Track"] as const;

  async function handleRefresh() {
    setRefreshing(true);
    await refreshProfiles();
    setRefreshing(false);
  }

  function handleSignOut() {
    if (Platform.OS === "web") {
      if (!(globalThis as Record<string, any>)["confirm"]?.("Sign out of your rider account?")) return;
      setLoggingOut(true);
      void logout().finally(() => setLoggingOut(false));
      return;
    }
    Alert.alert("Sign Out", "Sign out of your rider account?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign Out", style: "destructive",
        onPress: async () => {
          setLoggingOut(true);
          await logout();
          setLoggingOut(false);
        },
      },
    ]);
  }

  async function toggleProfile(profileId: number) {
    const isSelected = selectedProfileIds.includes(profileId);
    if (isSelected && selectedProfileIds.length === 1) return; // always keep at least 1
    const newIds = isSelected
      ? selectedProfileIds.filter(id => id !== profileId)
      : [...selectedProfileIds, profileId];
    await setSelectedProfileIds(newIds);
    await Haptics.selectionAsync();
  }

  async function handleSelectAll() {
    if (activeProfiles.length === profiles.length) {
      // Collapse to solo — first profile only
      await setSelectedProfileIds([profiles[0].id]);
    } else {
      // Expand to all profiles
      await setSelectedProfileIds(profiles.map(p => p.id));
    }
    await Haptics.selectionAsync();
  }

  const allSelected = activeProfiles.length === profiles.length;

  function activeSummary(): string {
    if (activeProfiles.length === 0) return "";
    if (activeProfiles.length === 1) {
      return `${activeProfiles[0].firstName} ${activeProfiles[0].lastName}`;
    }
    const names = activeProfiles.map(p => p.firstName).join(", ");
    return `${names} (${activeProfiles.length} riders)`;
  }

  const s = StyleSheet.create({
    scroll: { flex: 1 },
    container: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: Math.max(bottomSpace, (tabBarHeight > 0 ? tabBarHeight : 49 + insets.bottom) + 96), gap: 14 },
    pageTitle: { fontSize: 26, fontWeight: "800", color: colors.onGround, fontFamily: "Barlow_600SemiBold", letterSpacing: 0.5, textTransform: "uppercase" },
    pageSubtitle: { fontSize: 13, color: colors.onGroundMuted, fontFamily: "Roboto_400Regular", marginTop: 2 },
    sectionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 2 },
    sectionLabel: { fontSize: 11, fontWeight: "700", color: colors.onGroundMuted, fontFamily: "Roboto_700Bold", letterSpacing: 0.8, textTransform: "uppercase" },
    sectionHint: { fontSize: 11, color: colors.onGroundMuted, fontFamily: "Roboto_400Regular" },
    // Settings and account lists: one glass card, a row per setting
    listCard: { backgroundColor: colors.cardOverlay, borderRadius: 14, borderWidth: 2, ...colors.glassEdge, overflow: "hidden" },
    settingRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 13 },
    settingIcon: { width: 32, height: 32, borderRadius: 10, ...colors.tintFill(ACCENT, "18"), alignItems: "center", justifyContent: "center" },
    settingLabel: { fontSize: 15, color: colors.foreground, fontFamily: "Roboto_700Bold" },
    settingSub: { fontSize: 12, color: colors.mutedForeground, fontFamily: "Roboto_400Regular", marginTop: 1 },
    settingDivider: { height: 1, backgroundColor: colors.border, marginLeft: 58 },
    miniSeg: { flexDirection: "row", backgroundColor: colors.controlInset, borderRadius: 999, padding: 3, gap: 2 },
    miniSegBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
    // Other
    addBtn: {
      backgroundColor: colors.control, borderRadius: 14, padding: 16,
      flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
      borderWidth: 2, borderColor: colors.outline, borderStyle: "dashed",
    },
    addBtnText: { fontSize: 14, color: colors.onControl, fontFamily: "Roboto_700Bold" },
    emptyBox: {
      backgroundColor: colors.cardOverlay, borderRadius: 14, padding: 32,
      alignItems: "center", gap: 8,
      borderWidth: 2, ...colors.glassEdge,
    },
    emptyTitle: { fontSize: 16, fontWeight: "700", color: colors.foreground, fontFamily: "Roboto_700Bold" },
    emptyText: { fontSize: 13, color: colors.mutedForeground, fontFamily: "Roboto_400Regular", textAlign: "center" },
    infoText: { fontSize: 12, color: colors.mutedForeground, fontFamily: "Roboto_400Regular", lineHeight: 18 },
  });

  return (
    <View style={{ flex: 1 }}>
    {/* The logo row stays put; the page scrolls beneath it. */}
    <View style={{ paddingTop: brandBarTop(insets.top), paddingHorizontal: 20 }}>
      <BrandBar />
    </View>
    <ScrollView
      style={s.scroll}
      contentContainerStyle={s.container}
      showsVerticalScrollIndicator={false}
      // Buttons work on the first tap while the keyboard is up, and iOS scrolls the field above it.
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.onGround} />}
    >
      {/* Account section */}
      <View style={{ marginTop: -16, paddingBottom: 10, paddingHorizontal: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Text style={s.pageTitle}>My Profiles</Text>
          <MaterialCommunityIcons name="account-circle-outline" size={26} color={colors.onGround} accessibilityElementsHidden importantForAccessibility="no" />
        </View>
        <Text style={s.pageSubtitle} numberOfLines={1}>
          Signed in as <Text style={{ fontFamily: "Roboto_700Bold", color: colors.onGround }}>{account?.email}</Text>
        </Text>
      </View>

      {/* Rider profiles */}
      <View style={s.sectionRow}>
        <View style={{ flex: 1 }}>
          <Text style={s.sectionLabel}>Riders</Text>
          <Text style={s.sectionHint}>Checked riders drive the app. Tap the check to show or hide a rider.</Text>
        </View>
        {profiles.length > 1 && (
          <Pressable accessibilityRole="button"
            onPress={handleSelectAll}
            style={({ pressed }) => ({
              paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999,
              backgroundColor: allSelected ? ACCENT : colors.control,
              borderWidth: 2, borderColor: allSelected ? ACCENT : colors.outline,
              opacity: pressed ? 0.7 : 1, flexDirection: "row", alignItems: "center", gap: 4,
            })}
          >
            <Feather name={allSelected ? "minus" : "check-square"} size={12} color={allSelected ? "#fff" : colors.onControlMuted} />
            <Text style={{ fontSize: 12, fontWeight: "700", color: allSelected ? "#fff" : colors.onControlMuted, fontFamily: "Roboto_700Bold" }}>
              {allSelected ? "Solo" : "All"}
            </Text>
          </Pressable>
        )}
      </View>

      {profiles.length === 0 && profilesStatus !== "loaded" ? (
        // Still loading, or the list couldn't be fetched: not "no profiles".
        <View style={{ marginHorizontal: -16 }}><NoProfileLinked variant="card" /></View>
      ) : profiles.length === 0 ? (
        <View style={s.emptyBox}><GlassBlur />
          <Feather name="user" size={36} color={colors.mutedForeground} />
          <Text style={s.emptyTitle}>No Rider Profiles</Text>
          <Text style={s.emptyText}>
            No profiles linked yet. Register for an event with this email or add a profile manually.
          </Text>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          {profiles.map(profile => {
            const isSelected = selectedProfileIds.includes(profile.id);
            return (
              <RiderCard
                key={profile.id}
                profile={profile}
                selected={isSelected}
                isOnlyOne={isSelected && selectedProfileIds.length === 1}
                onToggle={() => { void toggleProfile(profile.id); }}
              />
            );
          })}
        </View>
      )}

      <PressableScale style={s.addBtn} onPress={() => router.push("/rider/new" as any)}>
        <Feather name="user-plus" size={16} color={colors.onControl} />
        <Text style={s.addBtnText}>Add Rider Profile</Text>
      </PressableScale>

      {/* ─── My Garage ───────────────────────────────── */}
      {profiles.length > 0 && (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8, marginTop: 4 }}>
            <Text style={{ fontSize: 11, fontWeight: "700", color: colors.onGroundMuted, fontFamily: "Roboto_700Bold", letterSpacing: 0.8, textTransform: "uppercase" }}>My Garage</Text>
            <Text style={{ fontSize: 11, color: colors.onGroundMuted, fontFamily: "Roboto_400Regular" }}>— riding level & maintenance</Text>
          </View>

          {profiles.map(profile => {
            const info = bikeInfoMap[profile.id] ?? {};
            // Bike make/model/year come from the server-stored rider profile
            const defaultBike = profile.bikes?.find(b => b.isDefault) ?? profile.bikes?.[0];
            const bikeStr = defaultBike
              ? [defaultBike.bikeYear, defaultBike.bikeManufacturer, defaultBike.bikeModel].filter(Boolean).join(" ")
              : "";
            const isExpanded = expandedGarageId === profile.id;
            const LEVELS = ["Beginner", "Intermediate", "Advanced", "Expert"];

            return (
              <View key={`garage-${profile.id}`} style={{
                backgroundColor: colors.cardOverlay, borderRadius: 14, marginBottom: 10,
                borderWidth: 2, ...colors.glassEdge, overflow: "hidden",
              }}><GlassBlur />
                {/* Header row — tap to expand experience picker */}
                <Pressable accessibilityRole="button"
                  onPress={() => {
                    if (isExpanded) {
                      setExpandedGarageId(null);
                    } else {
                      setExpandedGarageId(profile.id);
                      setGarageEdit({ rideExperience: info.rideExperience ?? "", bikeHours: info.bikeHours ?? "", raceTypes: (profile.raceTypes ?? []).filter(t => t !== "Supermoto") }); // no longer offered; drops off on the next save
                    }
                  }}
                  style={({ pressed }) => ({
                    flexDirection: "row", alignItems: "center", gap: 10,
                    padding: 14, opacity: pressed ? 0.75 : 1,
                  })}
                >
                  <View style={{ width: 32, height: 32, borderRadius: 6, ...colors.tintFill(ACCENT, "18"), alignItems: "center", justifyContent: "center" }}>
                    <DirtBikeIcon size={20} color={colors.onMark} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13, fontWeight: "700", color: colors.foreground, fontFamily: "Roboto_700Bold" }}>
                      {profile.firstName} {profile.lastName}
                    </Text>
                    {(profile.bikes && profile.bikes.length > 0) ? (
                      <Text style={{ fontSize: 12, color: colors.accentText, fontFamily: "Roboto_500Medium", marginTop: 1 }}>
                        {bikeStr || `${profile.bikes.length} bike${profile.bikes.length === 1 ? "" : "s"}`}
                      </Text>
                    ) : (
                      <Text style={{ fontSize: 12, color: colors.mutedForeground, fontFamily: "Roboto_400Regular", marginTop: 1 }}>
                        No bikes yet — expand to add one
                      </Text>
                    )}
                    {info.rideExperience && (
                      <Text style={{ fontSize: 11, color: colors.mutedForeground, fontFamily: "Roboto_400Regular", marginTop: 1, textTransform: "capitalize" }}>
                        {info.rideExperience} rider
                      </Text>
                    )}
                  </View>
                  <Feather
                    name={isExpanded ? "chevron-up" : "chevron-down"}
                    size={16} color={colors.mutedForeground}
                  />
                </Pressable>

                {/* Expanded: experience picker + link to full edit */}
                {isExpanded && (
                  <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 12, borderTopWidth: 2, borderTopColor: colors.outline }}>
                    <View style={{ height: 6 }} />

                    {/* Bike garage list */}
                    <View>
                      <Text style={{ fontSize: 10, fontWeight: "700", color: colors.mutedForeground, fontFamily: "Roboto_700Bold", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 8 }}>My Bikes</Text>
                      {(!profile.bikes || profile.bikes.length === 0) && showAddBike !== profile.id && (
                        <Text style={{ fontSize: 13, color: colors.mutedForeground, fontFamily: "Roboto_400Regular", fontStyle: "italic", marginBottom: 8 }}>No bikes yet</Text>
                      )}
                      {(profile.bikes ?? []).map(bike => {
                        const bs = [bike.bikeYear, bike.bikeManufacturer, bike.bikeModel].filter(Boolean).join(" ") || "Unnamed bike";
                        return (
                          <Pressable
                            key={bike.id}
                            accessibilityRole="button"
                            accessibilityLabel={bike.isDefault ? `${bs}, your main bike` : `Make ${bs} your main bike`}
                            onPress={async () => {
                              if (!bike.isDefault && await bikeRequest(`/api/rider/profiles/${profile.id}/bikes/${bike.id}/set-default`, { method: "POST" }, "Bike not changed")) {
                                await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                              }
                            }}
                            style={({ pressed }) => ({
                              flexDirection: "row", alignItems: "center", gap: 10,
                              paddingHorizontal: 12, paddingVertical: 10,
                              borderRadius: 10, borderWidth: 2,
                              borderColor: bike.isDefault ? ACCENT : colors.outline,
                              backgroundColor: bike.isDefault ? colors.tint(ACCENT, "10") : colors.background,
                              marginBottom: 6, opacity: pressed ? 0.75 : 1,
                            })}
                          >
                            <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: bike.isDefault ? ACCENT : colors.outline, backgroundColor: bike.isDefault ? ACCENT : "transparent", alignItems: "center", justifyContent: "center" }}>
                              {bike.isDefault && <Feather name="check" size={11} color="#fff" />}
                            </View>
                            <Text style={{ flex: 1, fontSize: 13, color: colors.foreground, fontFamily: "Roboto_700Bold" }}>{bs}</Text>
                            <Pressable
                              onPress={() => {
                                // A small icon inside a tappable row: ask before removing.
                                Alert.alert("Remove this bike?", bs, [
                                  { text: "Cancel", style: "cancel" },
                                  { text: "Remove", style: "destructive", onPress: async () => {
                                    if (await bikeRequest(`/api/rider/profiles/${profile.id}/bikes/${bike.id}`, { method: "DELETE" }, "Bike not removed")) await Haptics.selectionAsync();
                                  } },
                                ]);
                              }}
                              style={({ pressed }) => ({ padding: 4, opacity: pressed ? 0.6 : 1 })}
                              hitSlop={8}
                              accessibilityRole="button"
                              accessibilityLabel={`Remove ${bs}`}
                            >
                              <Feather name="trash-2" size={14} color={colors.errorText} />
                            </Pressable>
                          </Pressable>
                        );
                      })}
                      {showAddBike === profile.id ? (
                        <View style={{ borderWidth: 2, borderColor: colors.outline, borderRadius: 10, padding: 12, gap: 8, backgroundColor: colors.background }}>
                          <BikePicker value={addBikeForm} onChange={setAddBikeForm} disabled={addBikeSaving} />
                          <View style={{ flexDirection: "row", gap: 8 }}>
                            <Pressable accessibilityRole="button"
                              onPress={() => { setShowAddBike(null); setAddBikeForm(NO_BIKE); }}
                              style={({ pressed }) => ({ flex: 1, alignItems: "center", paddingVertical: 9, borderRadius: 999, backgroundColor: colors.muted, opacity: pressed ? 0.7 : 1 })}
                            >
                              <Text style={{ fontSize: 13, color: colors.mutedForeground, fontFamily: "Roboto_700Bold" }}>Cancel</Text>
                            </Pressable>
                            <Pressable accessibilityRole="button"
                              disabled={addBikeSaving}
                              onPress={async () => {
                                const problem = bikeChoiceProblem(addBikeForm);
                                if (problem) {
                                  Alert.alert("Add a bike", problem);
                                  return;
                                }
                                const bike = { bikeManufacturer: addBikeForm.make.trim(), bikeModel: addBikeForm.model.trim(), bikeYear: addBikeForm.year.trim(), notListed: addBikeForm.notListed };
                                setAddBikeSaving(true);
                                try {
                                  // The form closes only once the bike is really saved.
                                  if (!(await bikeRequest(`/api/rider/profiles/${profile.id}/bikes`, { method: "POST", body: JSON.stringify(bike) }, "Bike not added"))) return;
                                  setShowAddBike(null);
                                  setAddBikeForm(NO_BIKE);
                                  await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                                } finally {
                                  setAddBikeSaving(false);
                                }
                              }}
                              style={({ pressed }) => ({ flex: 1, alignItems: "center", paddingVertical: 9, borderRadius: 999, backgroundColor: ACCENT, opacity: pressed || addBikeSaving ? 0.75 : 1 })}
                            >
                              {addBikeSaving ? <ActivityIndicator size="small" color="#fff" /> : <Text style={{ fontSize: 13, color: "#fff", fontFamily: "Roboto_700Bold" }}>Add Bike</Text>}
                            </Pressable>
                          </View>
                        </View>
                      ) : (
                        <Pressable accessibilityRole="button"
                          onPress={() => { setShowAddBike(profile.id); setAddBikeForm(NO_BIKE); }}
                          style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, borderWidth: 2, borderColor: colors.outline, borderStyle: "dashed", opacity: pressed ? 0.7 : 1, backgroundColor: colors.background })}
                        >
                          <Feather name="plus" size={14} color={colors.mutedForeground} />
                          <Text style={{ fontSize: 13, color: colors.mutedForeground, fontFamily: "Roboto_700Bold" }}>Add bike</Text>
                        </Pressable>
                      )}
                    </View>

                    {/* Engine Hours */}
                    <View>
                      <Text style={{ fontSize: 10, fontWeight: "700", color: colors.mutedForeground, fontFamily: "Roboto_700Bold", textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 8 }}>
                        Current Engine Hours — used for maintenance intervals
                      </Text>
                      <TextInput accessibilityLabel="Current engine hours"
                        keyboardType="numeric"
                        returnKeyType="done"
                        placeholder="e.g. 48"
                        placeholderTextColor={colors.fieldHint}
                        value={garageEdit.bikeHours}
                        onChangeText={v => setGarageEdit(prev => ({ ...prev, bikeHours: v.replace(/[^0-9]/g, "") }))}
                        style={{
                          borderWidth: 2, borderColor: colors.outline, borderRadius: 999,
                          paddingHorizontal: 16, paddingVertical: 10,
                          fontSize: 15, color: colors.fieldInk, fontFamily: "Roboto_400Regular",
                          backgroundColor: colors.field,
                        }}
                      />
                    </View>

                    {/* Experience Level */}
                    <View>
                      <Text style={{ fontSize: 10, fontWeight: "700", color: colors.mutedForeground, fontFamily: "Roboto_700Bold", textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 8 }}>
                        Riding Experience — used by Rocky AI
                      </Text>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                        {LEVELS.map(lvl => {
                          const selected = garageEdit.rideExperience.toLowerCase() === lvl.toLowerCase();
                          return (
                            <Pressable accessibilityRole="button" accessibilityState={{ selected: selected }}
                              key={lvl}
                              onPress={() => setGarageEdit(prev => ({ ...prev, rideExperience: lvl.toLowerCase() }))}
                              style={({ pressed }) => ({
                                paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999,
                                backgroundColor: selected ? ACCENT : colors.background,
                                borderWidth: 2, borderColor: selected ? ACCENT : colors.outline,
                                opacity: pressed ? 0.75 : 1,
                              })}
                            >
                              <Text style={{ fontSize: 13, fontWeight: "600", color: selected ? "#fff" : colors.mutedForeground, fontFamily: "Roboto_700Bold" }}>{lvl}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>

                    {/* Race Types */}
                    <View>
                      <Text style={{ fontSize: 10, fontWeight: "700", color: colors.mutedForeground, fontFamily: "Roboto_700Bold", textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 8 }}>
                        Race Types — used by Rocky AI
                      </Text>
                      <View style={{ gap: 6 }}>
                        {RACE_TYPES.map(discipline => {
                          const isChecked = garageEdit.raceTypes.includes(discipline);
                          return (
                            <Pressable accessibilityRole="button"
                              key={discipline}
                              onPress={() => {
                                const next = isChecked
                                  ? garageEdit.raceTypes.filter(t => t !== discipline)
                                  : [...garageEdit.raceTypes, discipline];
                                setGarageEdit(prev => ({ ...prev, raceTypes: next }));
                                void Haptics.selectionAsync();
                              }}
                              style={({ pressed }) => ({
                                flexDirection: "row", alignItems: "center", gap: 10,
                                paddingHorizontal: 12, paddingVertical: 10,
                                borderRadius: 10, borderWidth: 2,
                                borderColor: isChecked ? ACCENT : colors.outline,
                                backgroundColor: isChecked ? colors.tint(ACCENT, "12") : colors.background,
                                opacity: pressed ? 0.75 : 1,
                              })}
                            >
                              <View style={{
                                width: 20, height: 20, borderRadius: 6,
                                // Not colors.outline: it's transparent, so an empty box couldn't be seen.
                                borderWidth: 2, borderColor: isChecked ? ACCENT : colors.mutedForeground,
                                backgroundColor: isChecked ? ACCENT : "transparent",
                                alignItems: "center", justifyContent: "center",
                              }}>
                                {isChecked && <Feather name="check" size={12} color="#fff" />}
                              </View>
                              <Text style={{ fontSize: 14, fontWeight: "600", color: isChecked ? colors.accentText : colors.foreground, fontFamily: "Roboto_700Bold" }}>
                                {discipline}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>

                    {/* Save experience */}
                    <Pressable accessibilityRole="button"
                      onPress={async () => {
                        setGarageSaving(true);
                        try {
                          const [, res] = await Promise.all([
                            setBikeInfo(profile.id, { rideExperience: garageEdit.rideExperience, bikeHours: garageEdit.bikeHours }),
                            riderFetch(`/api/rider/profiles/${profile.id}`, {
                              method: "PATCH",
                              body: JSON.stringify({ raceTypes: garageEdit.raceTypes }),
                            }),
                          ]);
                          if (!res.ok) {
                            const data = await res.json().catch(() => null);
                            throw new Error(data?.error ?? `Couldn't save your race types (error ${res.status}).`);
                          }
                          await refreshProfiles();
                          setExpandedGarageId(null);
                          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                        } catch (e: any) {
                          const msg = e instanceof TypeError ? NETWORK_ERROR_MESSAGE : (e?.message ?? "Couldn't save garage settings");
                          Alert.alert("Garage not saved", msg);
                          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
                        } finally {
                          setGarageSaving(false);
                        }
                      }}
                      disabled={garageSaving}
                      style={({ pressed }) => ({
                        backgroundColor: ACCENT, borderRadius: 999, paddingVertical: 12,
                        alignItems: "center", opacity: pressed || garageSaving ? 0.75 : 1,
                      })}
                    >
                      {garageSaving ? (
                        <ActivityIndicator color="#fff" size="small" />
                      ) : (
                        <Text style={{ color: "#fff", fontSize: 14, fontWeight: "700", fontFamily: "Roboto_700Bold" }}>Save Garage Settings</Text>
                      )}
                    </Pressable>
                  </View>
                )}

              </View>
            );
          })}
        </>
      )}

      {/* ─── Settings ─────────────────────────────────── */}
      <Text style={[s.sectionLabel, { marginTop: 6 }]}>Settings</Text>
      <View style={s.listCard}><GlassBlur />
          <Pressable accessibilityRole="button" onPress={() => router.push("/organizations" as any)} style={({ pressed }) => [s.settingRow, { opacity: pressed ? 0.75 : 1 }]}>
            <View style={s.settingIcon}><Feather name="flag" size={15} color={colors.onMark} /></View>
            <View style={{ flex: 1 }}>
              <Text style={s.settingLabel}>Race organizations</Text>
              <Text style={s.settingSub}>Clubs you race with and their alerts</Text>
            </View>
            <Feather name="chevron-right" size={16} color={colors.mutedForeground} />
          </Pressable>
        <View style={s.settingDivider} />
        {storeOffer?.enabled ? (
          <>
            <Pressable onPress={() => router.push("/store-credit" as any)} style={({ pressed }) => [s.settingRow, { opacity: pressed ? 0.75 : 1 }]}>
              <View style={s.settingIcon}><Feather name="gift" size={15} color={colors.onMark} /></View>
              <View style={{ flex: 1 }}>
                <Text style={s.settingLabel}>Store credit</Text>
                <Text style={s.settingSub}>What you've earned at Rocky Mountain ATV/MC</Text>
              </View>
              <Feather name="chevron-right" size={16} color={colors.mutedForeground} />
            </Pressable>
            <View style={s.settingDivider} />
          </>
        ) : null}
        <View style={s.settingRow}>
          <View style={s.settingIcon}><Feather name={themePref === "dark" ? "moon" : "sun"} size={15} color={colors.onMark} /></View>
          <Text style={[s.settingLabel, { flex: 1 }]}>Appearance</Text>
          <View style={s.miniSeg}>
            {(["light", "dark"] as ThemePreference[]).map(option => {
              const isActive = themePref === option;
              return (
                <PressableScale accessibilityState={{ selected: isActive }}
                  key={option}
                  onPress={async () => { setThemePref(option); await Haptics.selectionAsync(); }}
                  style={[s.miniSegBtn, isActive && { backgroundColor: ACCENT }]}
                >
                  <Feather name={option === "light" ? "sun" : "moon"} size={12} color={isActive ? "#fff" : colors.onControlMuted} />
                  <Text style={{ fontSize: 11, fontFamily: "Roboto_700Bold", color: isActive ? "#fff" : colors.onControlMuted }}>{option === "light" ? "Light" : "Dark"}</Text>
                </PressableScale>
              );
            })}
          </View>
        </View>
        <View style={s.settingDivider} />
          <Pressable accessibilityRole="button" onPress={() => { setShowSecurity(v => !v); setPwError(null); setPwSuccess(false); }} style={({ pressed }) => [s.settingRow, { opacity: pressed ? 0.75 : 1 }]}>
            <View style={s.settingIcon}><Feather name="lock" size={15} color={colors.onMark} /></View>
            <View style={{ flex: 1 }}>
              <Text style={s.settingLabel}>Security</Text>
              <Text style={s.settingSub}>{biometricHardware ? "Face ID / fingerprint and password" : "Change your password"}</Text>
            </View>
            <Feather name={showSecurity ? "chevron-up" : "chevron-down"} size={16} color={colors.mutedForeground} />
          </Pressable>
        {showSecurity && (
            <View style={{ paddingHorizontal: 14, paddingTop: 4, paddingBottom: 16, gap: 12 }}>
              {/* Biometric toggle */}
              {biometricHardware && (
                <PressableDim
                  onPress={handleToggleBiometric}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: biometricEnabled }}
                  accessibilityLabel={biometricType === "face" ? "Face ID sign-in" : "Fingerprint sign-in"}
                  style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
                >
                  <Feather
                    name={biometricType === "face" ? "aperture" : "check-circle"}
                    size={18}
                    color={biometricEnabled ? colors.accentText : colors.mutedForeground}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: "600", color: colors.foreground, fontFamily: "Roboto_700Bold" }}>
                      {biometricType === "face" ? "Face ID" : "Fingerprint"} sign-in
                    </Text>
                    <Text style={{ fontSize: 12, color: colors.mutedForeground, fontFamily: "Roboto_400Regular", marginTop: 1 }}>
                      {biometricEnabled ? "Enabled — tap to disable" : "Tap to enable quick biometric sign-in"}
                    </Text>
                  </View>
                  <View style={{
                    width: 44, height: 26, borderRadius: 14,
                    backgroundColor: biometricEnabled ? ACCENT : colors.muted,
                    justifyContent: "center",
                    paddingHorizontal: 3,
                  }}>
                    <View style={{
                      width: 20, height: 20, borderRadius: 10, backgroundColor: "#fff",
                      alignSelf: biometricEnabled ? "flex-end" : "flex-start",
                    }} />
                  </View>
                </PressableDim>
              )}

              {biometricHardware && !biometricEnabled && bioSetupOpen && (
                <View style={{ gap: 8 }}>
                  <Text style={{ fontSize: 12, color: colors.mutedForeground, fontFamily: "Roboto_400Regular" }}>
                    Enter your password once. It's stored in this device's secure keychain and used only for {biometricType === "face" ? "Face ID" : "fingerprint"} sign-in.
                  </Text>
                  {bioError && (
                    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8, backgroundColor: colors.errorFill, borderRadius: 6, padding: 10 }}>
                      <Feather name="alert-circle" size={14} color={colors.errorText} style={{ marginTop: 1 }} />
                      <Text style={{ flex: 1, fontSize: 13, color: colors.errorText, fontFamily: "Roboto_400Regular" }}>{bioError}</Text>
                    </View>
                  )}
                  <View style={{
                    borderWidth: 2, borderColor: colors.outline,
                    borderRadius: 999, backgroundColor: colors.field, paddingHorizontal: 16,
                  }}>
                    <TextInput accessibilityLabel="Your password" autoComplete="current-password" textContentType="password"
                      style={{ paddingVertical: 12, fontSize: 14, color: colors.fieldInk, fontFamily: "Roboto_400Regular" }}
                      placeholder="Your password"
                      placeholderTextColor={colors.fieldHint}
                      secureTextEntry
                      value={bioPassword}
                      onChangeText={setBioPassword}
                      autoCapitalize="none"
                      returnKeyType="done"
                      onSubmitEditing={handleConfirmBiometric}
                    />
                  </View>
                  <Pressable accessibilityRole="button"
                    onPress={handleConfirmBiometric}
                    disabled={bioSaving}
                    style={({ pressed }) => ({
                      backgroundColor: ACCENT, borderRadius: 999, paddingVertical: 13,
                      alignItems: "center", opacity: pressed || bioSaving ? 0.75 : 1,
                    })}
                  >
                    {bioSaving
                      ? <ActivityIndicator color="#fff" size="small" />
                      : <Text style={{ color: "#fff", fontSize: 14, fontWeight: "700", fontFamily: "Roboto_700Bold" }}>
                          Turn On {biometricType === "face" ? "Face ID" : "Fingerprint"}
                        </Text>
                    }
                  </Pressable>
                </View>
              )}

              {biometricHardware && (
                <View style={{ height: 1, backgroundColor: colors.border }} />
              )}

              {/* Change password */}
              <Text style={{ fontSize: 13, fontWeight: "700", color: colors.mutedForeground, fontFamily: "Roboto_700Bold", textTransform: "uppercase", letterSpacing: 0.5 }}>
                Change Password
              </Text>

              {pwSuccess ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.successTint, borderRadius: 6, padding: 10 }}>
                  <Feather name="check-circle" size={14} color={colors.success} />
                  <Text style={{ fontSize: 13, color: colors.success, fontFamily: "Roboto_400Regular" }}>Password updated successfully</Text>
                </View>
              ) : (
                <>
                  {pwError && (
                    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8, backgroundColor: colors.errorFill, borderRadius: 6, padding: 10 }}>
                      <Feather name="alert-circle" size={14} color={colors.errorText} style={{ marginTop: 1 }} />
                      <Text style={{ flex: 1, fontSize: 13, color: colors.errorText, fontFamily: "Roboto_400Regular" }}>{pwError}</Text>
                    </View>
                  )}
                  <View style={{
                    borderWidth: 2, borderColor: colors.outline,
                    borderRadius: 999, backgroundColor: colors.field, paddingHorizontal: 16,
                  }}>
                    <TextInput accessibilityLabel="Current password" autoComplete="current-password" textContentType="password"
                      style={{ paddingVertical: 12, fontSize: 14, color: colors.fieldInk, fontFamily: "Roboto_400Regular" }}
                      placeholder="Current password"
                      placeholderTextColor={colors.fieldHint}
                      secureTextEntry
                      value={pwCurrent}
                      onChangeText={setPwCurrent}
                      autoCapitalize="none"
                    />
                  </View>
                  <View style={{
                    borderWidth: 2, borderColor: colors.outline,
                    borderRadius: 999, backgroundColor: colors.field, paddingHorizontal: 16,
                  }}>
                    <TextInput accessibilityLabel="New password, minimum 8 characters" autoComplete="new-password" textContentType="newPassword"
                      style={{ paddingVertical: 12, fontSize: 14, color: colors.fieldInk, fontFamily: "Roboto_400Regular" }}
                      placeholder="New password (min 8 characters)"
                      placeholderTextColor={colors.fieldHint}
                      secureTextEntry
                      value={pwNew}
                      onChangeText={setPwNew}
                      autoCapitalize="none"
                    />
                  </View>
                  <View style={{
                    borderWidth: 2, borderColor: colors.outline,
                    borderRadius: 999, backgroundColor: colors.field, paddingHorizontal: 16,
                  }}>
                    <TextInput accessibilityLabel="Confirm new password" autoComplete="new-password" textContentType="newPassword"
                      style={{ paddingVertical: 12, fontSize: 14, color: colors.fieldInk, fontFamily: "Roboto_400Regular" }}
                      placeholder="Confirm new password"
                      placeholderTextColor={colors.fieldHint}
                      secureTextEntry
                      value={pwConfirm}
                      onChangeText={setPwConfirm}
                      autoCapitalize="none"
                      returnKeyType="done"
                      onSubmitEditing={handleChangePassword}
                    />
                  </View>
                  <Pressable accessibilityRole="button"
                    onPress={handleChangePassword}
                    disabled={pwSaving}
                    style={({ pressed }) => ({
                      backgroundColor: ACCENT, borderRadius: 999, paddingVertical: 13,
                      alignItems: "center", opacity: pressed || pwSaving ? 0.75 : 1,
                    })}
                  >
                    {pwSaving
                      ? <ActivityIndicator color="#fff" size="small" />
                      : <Text style={{ color: "#fff", fontSize: 14, fontWeight: "700", fontFamily: "Roboto_700Bold" }}>Update Password</Text>
                    }
                  </Pressable>
                </>
              )}
            </View>
        )}
        <View style={s.settingDivider} />
          <Pressable accessibilityRole="button" onPress={() => setShowLinkHelp(v => !v)} style={({ pressed }) => [s.settingRow, { opacity: pressed ? 0.75 : 1 }]}>
            <View style={s.settingIcon}><Feather name="link" size={15} color={colors.onMark} /></View>
            <View style={{ flex: 1 }}>
              <Text style={s.settingLabel}>How profiles link</Text>
            </View>
            <Feather name={showLinkHelp ? "chevron-up" : "chevron-down"} size={16} color={colors.mutedForeground} />
          </Pressable>
        {showLinkHelp && (
          <Text style={[s.infoText, { paddingHorizontal: 16, paddingBottom: 14 }]}>
            Rider profiles link by email. Register a family member with this email and they show up here. Check several riders to see their combined schedule, history and stats.
          </Text>
        )}
        <View style={s.settingDivider} />
          <Pressable accessibilityRole="button" onPress={handleOpenPrivacy} style={({ pressed }) => [s.settingRow, { opacity: pressed ? 0.75 : 1 }]}>
            <View style={s.settingIcon}><Feather name="shield" size={15} color={colors.onMark} /></View>
            <View style={{ flex: 1 }}>
              <Text style={s.settingLabel}>Privacy policy</Text>
            </View>
            <Feather name="external-link" size={15} color={colors.mutedForeground} />
          </Pressable>
        <View style={s.settingDivider} />
          <Pressable accessibilityRole="switch" accessibilityState={{ checked: aiAllowed }} accessibilityLabel="Rocky's AI" onPress={handleAiSetting} style={({ pressed }) => [s.settingRow, { opacity: pressed ? 0.75 : 1 }]}>
            <View style={s.settingIcon}><Feather name="zap" size={15} color={colors.onMark} /></View>
            <View style={{ flex: 1 }}>
              <Text style={s.settingLabel}>Rocky's AI</Text>
              <Text style={s.settingSub}>{aiAllowed ? "On. Tap to stop sending your details to Anthropic." : "Off. Tap to use Rocky, training plans and maintenance schedules."}</Text>
            </View>
            <Text style={s.settingLabel}>{aiAllowed ? "On" : "Off"}</Text>
          </Pressable>
        <View style={s.settingDivider} />
          <Pressable accessibilityRole="button" onPress={() => router.push("/blocked" as any)} style={({ pressed }) => [s.settingRow, { opacity: pressed ? 0.75 : 1 }]}>
            <View style={s.settingIcon}><Feather name="slash" size={15} color={colors.onMark} /></View>
            <View style={{ flex: 1 }}>
              <Text style={s.settingLabel}>Blocked riders</Text>
            </View>
            <Feather name="chevron-right" size={16} color={colors.mutedForeground} />
          </Pressable>
        <View style={s.settingDivider} />
          <Pressable accessibilityRole="button"
            onPress={() => { Linking.openURL("mailto:support@rockymountainatv.com?subject=RM%20Roost%20app").catch(() => Alert.alert("Contact support", "Email support@rockymountainatv.com")); }}
            style={({ pressed }) => [s.settingRow, { opacity: pressed ? 0.75 : 1 }]}>
            <View style={s.settingIcon}><Feather name="mail" size={15} color={colors.onMark} /></View>
            <View style={{ flex: 1 }}>
              <Text style={s.settingLabel}>Contact support</Text>
              <Text style={s.infoText}>Report a problem or a rider: support@rockymountainatv.com</Text>
            </View>
            <Feather name="external-link" size={15} color={colors.mutedForeground} />
          </Pressable>
      </View>

      {/* ─── Account ──────────────────────────────────── */}
      <View style={s.listCard}><GlassBlur />
        <Pressable accessibilityRole="button" onPress={handleSignOut} disabled={loggingOut} style={({ pressed }) => [s.settingRow, { opacity: pressed ? 0.75 : 1 }]}>
          <View style={[s.settingIcon, { backgroundColor: colors.chip }]}>
            {loggingOut ? <ActivityIndicator color={colors.onChip} size="small" /> : <Feather name="log-out" size={15} color={colors.onChip} />}
          </View>
          <Text style={[s.settingLabel, { flex: 1 }]}>Sign out</Text>
        </Pressable>
        <View style={s.settingDivider} />
        <Pressable accessibilityRole="button" onPress={handleDeleteAccount} disabled={deletingAccount || loggingOut} style={({ pressed }) => [s.settingRow, { opacity: pressed ? 0.75 : 1 }]}>
          <View style={[s.settingIcon, { backgroundColor: colors.primary }]}>
            {deletingAccount ? <ActivityIndicator color={colors.onMark} size="small" /> : <Feather name="trash-2" size={15} color={colors.onMark} />}
          </View>
          <Text style={[s.settingLabel, { flex: 1, color: colors.errorText }]}>Delete account</Text>
        </Pressable>
      </View>

      <Text style={[s.infoText, { textAlign: "center", marginTop: 4, color: colors.onGroundMuted }]} accessibilityLabel={appVersionLabel()}>
        {appVersionLabel()}
      </Text>
    </ScrollView>
    </View>
  );
}

// ─── Root screen ─────────────────────────────────────────────────────────────

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const { isAuthenticated, isLoading } = useRiderAuth();

  if (isLoading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.ground }}>
        <ActivityIndicator color={colors.onGround} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.ground, paddingTop: isAuthenticated ? 0 : insets.top }}>
      <DirtBackground />
      {isAuthenticated ? <ProfileList /> : <AuthForm />}
    </View>
  );
}
