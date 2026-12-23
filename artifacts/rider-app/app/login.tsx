import { API_BASE_URL } from "@/lib/apiBase";
import { PressableScale } from "@/components/PressableScale";
import { PressableDim } from "@/components/PressableDim";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import * as LocalAuthentication from "expo-local-authentication";
import { useRouter } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  BackHandler,
  Easing,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useRiderAuth } from "@/context/AuthContext";
import { RoostLogo } from "@/components/RoostLogo";
import { useColors } from "@/hooks/useColors";
import { postJson } from "@/lib/friendlyErrors";
import { useSignupRefusal } from "@/lib/signupAge";
import { birthDateToStored, maskBirthDate } from "@/utils/birthDate";
import { suggestEmailFix } from "@/lib/emailTypos";
import { webUrl } from "@/lib/apiBase";
import { openInApp } from "@/lib/inAppBrowser";

/** Show an alert and resolve with the value of the button the user tapped. */
function choose<T>(title: string, message: string, buttons: { text: string; value: T; style?: "cancel" | "destructive" }[]): Promise<T> {
  return new Promise(resolve => {
    Alert.alert(title, message, buttons.map(b => ({ text: b.text, style: b.style, onPress: () => resolve(b.value) })), { cancelable: false });
  });
}

const BASE_URL = API_BASE_URL;

export default function LoginScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { login, register, logout, loginWithBiometric, biometricEnabled, account, needsVerification, verifyEmail, resendVerification } = useRiderAuth();

  const [mode, setMode] = useState<"login" | "register" | "forgot">("login");
  const [birthDate, setBirthDate] = useState("");
  const { refused, noteRefusal } = useSignupRefusal();
  // Android's back button leaves "Forgot password" for Sign In, like a page would.
  useEffect(() => {
    if (mode !== "forgot") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setMode("login"); setForgotSent(false); setError(null);
      return true;
    });
    return () => sub.remove();
  }, [mode]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const cantSubmit = !email.trim() || !password || (mode === "register" && (birthDate.length < 10 || !!refused));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricType, setBiometricType] = useState<"face" | "fingerprint">("face");
  // The email-code step (a new account, or signing in before confirming the email).
  const [code, setCode] = useState("");
  const [codeNotice, setCodeNotice] = useState<string | null>(null);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (Platform.OS === "web") return;
    async function checkBiometrics() {
      const hasHw = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (hasHw && enrolled) {
        setBiometricAvailable(true);
        const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
        const hasFace = types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION);
        setBiometricType(hasFace ? "face" : "fingerprint");
      }
    }
    void checkBiometrics();
  }, []);

  const showBiometric = biometricAvailable && biometricEnabled && mode === "login";

  async function handleBiometric() {
    setLoading(true);
    setError(null);
    try {
      const verified = await loginWithBiometric();
      if (!verified) return; // the code step shows next
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.replace("/(tabs)" as any);
    } catch (e: any) {
      setError(e.message ?? "Biometric sign-in failed");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit() {
    if (loading) return; // the keyboard's Done key can fire while a request is running
    if (mode === "forgot") {
      if (!email.trim()) return;
      setLoading(true);
      setError(null);
      try {
        await postJson(`${BASE_URL}/api/rider/auth/forgot-password`, { email: email.trim().toLowerCase() }, "Couldn't send the reset email");
        setForgotSent(true);
      } catch (e: any) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (cantSubmit) return;
    setError(null);

    // A mistyped email signs in to nothing, or worse, creates a second empty
    // account that isn't linked to the rider's race history.
    let target = email.trim().toLowerCase();
    const fix = suggestEmailFix(target);
    if (fix) {
      const useFix = await choose("Check your email", `Did you mean ${fix}?`, [
        { text: `Keep ${target}`, value: false, style: "cancel" },
        { text: `Use ${fix}`, value: true },
      ]);
      if (useFix) { target = fix; setEmail(fix); }
    }

    if (mode === "register") {
      const confirmed = await choose(
        "Create account?",
        `Create an RM Roost account for\n${target}\n\nUse the same email you register for races with. That's how your rider profiles and results link to this account.`,
        [
          { text: "Edit email", value: false, style: "cancel" },
          { text: "Create account", value: true },
        ],
      );
      if (!confirmed) return;
    }

    setLoading(true);
    try {
      if (mode === "login") {
        const verified = await login(target, password);
        // Not confirmed yet: the code step shows next (a code was just emailed).
        if (!verified) { setPassword(""); setCode(""); setCodeNotice(null); return; }
      } else {
        const { linkedProfiles: linked, emailVerified } = await register(target, password, birthDateToStored(birthDate));
        if (!emailVerified) { setPassword(""); setCode(""); setCodeNotice(null); return; }
        if (linked === 0) {
          setLoading(false);
          const signOut = await choose(
            "No rider profiles found",
            `No race registrations use ${target} yet.\n\nIf you've raced before, you probably registered with a different email. Sign out and sign in (or create your account) with that email instead.\n\nNew to racing? Continue, then register for an event with this email.`,
            [
              { text: "Use a different email", value: true, style: "cancel" },
              { text: "Continue", value: false },
            ],
          );
          if (signOut) {
            await logout();
            setMode("login");
            setPassword("");
            return;
          }
        }
      }
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.replace("/(tabs)" as any);
    } catch (e: any) {
      noteRefusal(e);
      setError(e.message ?? "Sign-in failed. Please try again.");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setLoading(false);
    }
  }


  const s = StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.ground },
    container: {
      flexGrow: 1,
      backgroundColor: colors.ground,
      paddingTop: insets.top + 56,
      paddingBottom: insets.bottom + 32,
      paddingHorizontal: 28,
    },
    logoRow: { alignItems: "center", marginBottom: 48 },
    logoMark: { marginBottom: 28 },
    logoBox: {
      width: 72, height: 72, borderRadius: 16,
      backgroundColor: colors.primary,
      alignItems: "center", justifyContent: "center",
      marginBottom: 16,
    },
    appName: {
      fontSize: 28, fontWeight: "800", color: colors.onGround,
      fontFamily: "Barlow_600SemiBold", letterSpacing: -0.5, textAlign: "center",
    },
    tagline: {
      fontSize: 14, color: colors.onGroundMuted,
      fontFamily: "Roboto_400Regular", textAlign: "center", marginTop: 10, lineHeight: 20,
    },
    chips: { flexDirection: "row", justifyContent: "center", flexWrap: "wrap", gap: 8, marginTop: 22 },
    chip: {
      flexDirection: "row", alignItems: "center", gap: 6,
      backgroundColor: colors.control,
      paddingVertical: 5, paddingLeft: 5, paddingRight: 9, borderRadius: 999,
    },
    chipDot: { width: 18, height: 18, borderRadius: 9, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
    chipText: { fontSize: 11, color: colors.onControl, fontFamily: "Roboto_500Medium" },
    tabRow: {
      flexDirection: "row", backgroundColor: colors.muted,
      borderRadius: 999, padding: 3, marginBottom: 32,
    },
    tab: { flex: 1, paddingVertical: 9, borderRadius: 999, alignItems: "center" },
    tabActive: { backgroundColor: colors.card },
    tabText: { fontSize: 14, fontWeight: "600", color: colors.mutedForeground, fontFamily: "Roboto_700Bold" },
    tabTextActive: { color: colors.foreground },
    inputWrapper: {
      flexDirection: "row", alignItems: "center",
      backgroundColor: colors.field, borderRadius: 999,
      paddingHorizontal: 16, borderWidth: 2,
      borderColor: colors.outline, marginBottom: 16,
    },
    input: {
      flex: 1, paddingVertical: 14,
      fontSize: 16, color: colors.fieldInk,
      fontFamily: "Roboto_400Regular",
    },
    btn: {
      flexDirection: "row", gap: 8, justifyContent: "center",
      backgroundColor: colors.primary, paddingVertical: 16,
      borderRadius: 999, alignItems: "center", marginTop: 20,
    },
    btnDisabled: { opacity: 0.5 },
    btnText: { color: "#fff", fontWeight: "700", fontSize: 16, fontFamily: "Roboto_700Bold" },
    biometricBtn: {
      flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10,
      borderWidth: 2, borderColor: colors.outline,
      paddingVertical: 15, borderRadius: 999, marginTop: 12,
    },
    biometricText: { fontSize: 15, fontWeight: "600", color: colors.onGround, fontFamily: "Roboto_700Bold" },
    orRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 16 },
    orLine: { flex: 1, height: 2, backgroundColor: colors.outline },
    orText: { fontSize: 12, color: colors.onGroundMuted, fontFamily: "Roboto_400Regular" },
    error: {
      backgroundColor: colors.errorFill, borderRadius: 6, padding: 12,
      fontSize: 13, color: colors.errorText, fontFamily: "Roboto_400Regular", marginBottom: 12,
    },
    success: {
      backgroundColor: "#D1FAE5", borderRadius: 6, padding: 12,
      fontSize: 13, color: "#065F46", fontFamily: "Roboto_400Regular", marginBottom: 12,
    },
    footer: {
      marginTop: 32, alignItems: "center", gap: 8,
      borderTopWidth: 2, borderTopColor: colors.outline,
      paddingTop: 28,
    },
    footerText: { fontSize: 13, color: colors.onGroundMuted, fontFamily: "Roboto_400Regular", textAlign: "center", lineHeight: 18 },
    forgotLink: { marginTop: 8, alignItems: "center" },
    forgotText: { fontSize: 13, color: colors.onGroundAccent, fontFamily: "Roboto_400Regular" },
    backLink: { marginTop: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
    backText: { fontSize: 13, color: colors.onGroundMuted, fontFamily: "Roboto_400Regular" },
    poweredBy: {
      fontSize: 11, color: colors.onGroundMuted, fontFamily: "Roboto_500Medium", textAlign: "center",
      marginTop: 24, letterSpacing: 1, textTransform: "uppercase",
    },
  });

  // Hero slides in on first paint
  const heroAnim = useRef(new Animated.Value(0)).current;
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    Animated.timing(heroAnim, { toValue: 1, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [heroAnim]);
  const heroStyle = {
    opacity: heroAnim,
    transform: [{ translateX: heroAnim.interpolate({ inputRange: [0, 1], outputRange: [-40, 0] }) }],
  };

  // Logo + headline for the sign-in view
  const hero = (
    <Animated.View style={[s.logoRow, heroStyle]}>
      <View style={s.logoMark}>
        <RoostLogo height={110} color={colors.onGround} />
      </View>
      <Text style={s.appName}>RACE DAY STARTS HERE</Text>
      <Text style={s.tagline}>Live timing, results and race-day alerts for every event you enter.</Text>
      <View style={s.chips}>
        {([["clock", "Live timing"], ["bar-chart-2", "Results & stats"], ["bell", "Race alerts"]] as const).map(([icon, label]) => (
          <View key={label} style={s.chip}>
            <View style={s.chipDot}><Feather name={icon} size={11} color={colors.onMark} /></View>
            <Text style={s.chipText}>{label}</Text>
          </View>
        ))}
      </View>
    </Animated.View>
  );

  // Icon box + title for the code and forgot-password views
  const stepHeader = (icon: React.ComponentProps<typeof Feather>["name"], title: string, sub: string) => (
    <View style={s.logoRow}>
      <View style={s.logoBox}>
        <Feather name={icon} size={30} color="#fff" />
      </View>
      <Text style={s.appName}>{title}</Text>
      <Text style={s.tagline}>{sub}</Text>
    </View>
  );

  const shell = (children: React.ReactNode, compact = false) => (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={s.container} keyboardShouldPersistTaps="handled">
        {!compact && hero}
        {children}
        <Text style={s.poweredBy}>Rocky Mountain ATV/MC</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );

  async function handleVerify() {
    if (code.length !== 6) return;
    setLoading(true);
    setError(null);
    setCodeNotice(null);
    try {
      const linked = await verifyEmail(code);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (linked === 0) {
        Alert.alert(
          "No rider profiles found",
          `Your email is confirmed, but no race registrations use ${account?.email ?? "it"} yet.\n\nIf you've raced before, you probably registered with a different email: sign out (Profile tab) and use that one.\n\nNew to racing? Register for an event with this email.`,
        );
      }
      router.replace("/(tabs)" as any);
    } catch (e: any) {
      setError(e.message ?? "Couldn't check that code. Please try again.");
      setCode("");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    setResending(true);
    setError(null);
    setCodeNotice(null);
    try {
      await resendVerification();
      setCode("");
      setCodeNotice("New code sent. It expires in 15 minutes; earlier codes no longer work.");
    } catch (e: any) {
      setError(e.message ?? "Couldn't send a new code. Please try again.");
    } finally {
      setResending(false);
    }
  }

  // ── Confirm email view (6-digit code) ─────────────────────────────────────
  if (needsVerification && account) {
    return shell(
      <>
        {stepHeader(
          "mail",
          "Check your email",
          `We sent a 6-digit code to ${account.email}. Enter it to confirm this is your email. Your riders, results and race alerts appear once it's confirmed.`,
        )}

        {error && <Text style={s.error}>{error}</Text>}
        {codeNotice && !error && <Text style={s.success}>{codeNotice}</Text>}

        <View style={s.inputWrapper}>
          <Feather name="key" size={16} color={colors.fieldHint} style={{ marginRight: 10 }} />
          <TextInput
            style={[s.input, { fontSize: 22, letterSpacing: 8, fontFamily: "Roboto_700Bold" }]}
            placeholder="000000"
            placeholderTextColor={colors.fieldHint}
            value={code}
            onChangeText={v => { setCode(v.replace(/[^0-9]/g, "").slice(0, 6)); setError(null); }}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete={Platform.OS === "android" ? "sms-otp" : "one-time-code"}
            maxLength={6}
            returnKeyType="done"
            onSubmitEditing={handleVerify}
            accessibilityLabel="6-digit code"
            autoFocus
          />
        </View>

        <PressableScale
          style={[s.btn, (loading || code.length !== 6) && s.btnDisabled]}
          onPress={handleVerify}
          disabled={loading || code.length !== 6}
        >
          {loading
            ? <ActivityIndicator color="#fff" />
            : (
              <>
                <Text style={s.btnText}>Verify</Text>
                <Feather name="arrow-right" size={18} color="#fff" />
              </>
            )
          }
        </PressableScale>

        <Text style={[s.footerText, { marginTop: 18 }]}>Didn't get it? Check your spam folder, or ask for a new code.</Text>
        <PressableDim style={s.backLink} onPress={handleResend} disabled={resending} accessibilityRole="button">
          {resending ? <ActivityIndicator color={colors.onGround} /> : <Text style={[s.backText, { textDecorationLine: "underline" }]}>Resend code</Text>}
        </PressableDim>
        <PressableDim
          style={s.backLink}
          onPress={async () => { await logout(); setMode("login"); setCode(""); setError(null); setCodeNotice(null); }}
          accessibilityRole="button"
        >
          <Text style={s.backText}>Wrong email? Sign out</Text>
        </PressableDim>
      </>,
      true,
    );
  }

  // ── Forgot password view ──────────────────────────────────────────────────
  if (mode === "forgot") {
    return shell(
      <>
        {stepHeader("lock", "Forgot your password?", "We'll email you a link to set a new one.")}

        {error && <Text style={s.error}>{error}</Text>}

        {forgotSent ? (
          <>
            <Text style={s.success}>
              If an account exists for {email}, you'll receive a reset link shortly. Check your inbox and follow the link to set a new password.
            </Text>
            <PressableDim style={s.backLink} onPress={() => { setMode("login"); setForgotSent(false); setEmail(""); }}>
              <Feather name="arrow-left" size={15} color={colors.onGroundMuted} />
              <Text style={s.backText}>Back to Sign In</Text>
            </PressableDim>
          </>
        ) : (
          <>
            <View style={s.inputWrapper}>
              <Feather name="mail" size={16} color={colors.fieldHint} style={{ marginRight: 10 }} />
              <TextInput accessibilityLabel="Email address" autoComplete="email" textContentType="username"
                style={s.input}
                placeholder="Email address"
                placeholderTextColor={colors.fieldHint}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                autoCorrect={false}
                returnKeyType="send"
                onSubmitEditing={handleSubmit}
                autoFocus
              />
            </View>

            <PressableScale
              style={[s.btn, (loading || !email.trim()) && s.btnDisabled]}
              onPress={handleSubmit}
              disabled={loading || !email.trim()}
            >
              {loading
                ? <ActivityIndicator color="#fff" />
                : <Text style={s.btnText}>Send Reset Link</Text>
              }
            </PressableScale>

            <PressableDim style={s.backLink} onPress={() => { setMode("login"); setError(null); }}>
              <Feather name="arrow-left" size={15} color={colors.onGroundMuted} />
              <Text style={s.backText}>Back to Sign In</Text>
            </PressableDim>
          </>
        )}
      </>,
      true,
    );
  }

  // ── Login / Register view ─────────────────────────────────────────────────
  return shell(
    <>
      {/* Biometric quick-sign-in (login mode only, if enabled) */}
      {showBiometric && (
        <>
          <PressableScale
            style={[s.biometricBtn, loading && s.btnDisabled]}
            onPress={handleBiometric}
            disabled={loading}
          >
            <Feather name={biometricType === "face" ? "aperture" : "check-circle"} size={20} color={colors.onGroundAccent} />
            <Text style={s.biometricText}>
              {biometricType === "face" ? "Sign in with Face ID" : "Sign in with Fingerprint"}
            </Text>
          </PressableScale>
          <View style={s.orRow}>
            <View style={s.orLine} />
            <Text style={s.orText}>or use password</Text>
            <View style={s.orLine} />
          </View>
        </>
      )}

      {/* Login / Register tab toggle */}
      <View style={[s.tabRow, showBiometric && { marginTop: 16 }]}>
        <PressableScale style={[s.tab, mode === "login" && s.tabActive]} onPress={() => { setMode("login"); setError(null); }}>
          <Text style={[s.tabText, mode === "login" && s.tabTextActive]}>Sign In</Text>
        </PressableScale>
        <PressableScale style={[s.tab, mode === "register" && s.tabActive]} onPress={() => { setMode("register"); setError(null); }}>
          <Text style={[s.tabText, mode === "register" && s.tabTextActive]}>Create Account</Text>
        </PressableScale>
      </View>

      {(error || (mode === "register" && refused)) && <Text style={s.error}>{error ?? refused}</Text>}

      {/* Email */}
      <View style={s.inputWrapper}>
        <Feather name="mail" size={16} color={colors.fieldHint} style={{ marginRight: 10 }} />
        <TextInput accessibilityLabel="Email address" autoComplete="email" textContentType="username"
          style={s.input}
          placeholder="Email address"
          placeholderTextColor={colors.fieldHint}
          value={email}
          onChangeText={v => { setEmail(v); setError(null); }}
          autoCapitalize="none"
          keyboardType="email-address"
          autoCorrect={false}
          returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
          blurOnSubmit={false}
        />
      </View>

      {/* Password */}
      <View style={s.inputWrapper}>
        <Feather name="lock" size={16} color={colors.fieldHint} style={{ marginRight: 10 }} />
        <TextInput accessibilityLabel="Password" ref={passwordRef} autoComplete={mode === "register" ? "new-password" : "current-password"} textContentType={mode === "register" ? "newPassword" : "password"}
          style={s.input}
          placeholder="Password"
          placeholderTextColor={colors.fieldHint}
          value={password}
          onChangeText={v => { setPassword(v); setError(null); }}
          secureTextEntry={!showPassword}
          returnKeyType="done"
          onSubmitEditing={handleSubmit}
        />
        <PressableDim onPress={() => setShowPassword(v => !v)} hitSlop={8} accessibilityRole="button" accessibilityLabel={showPassword ? "Hide password" : "Show password"}>
          <Feather name={showPassword ? "eye-off" : "eye"} size={16} color={colors.fieldHint} />
        </PressableDim>
      </View>

      {mode === "register" && (
        <>
          <View style={s.inputWrapper}>
            <Feather name="calendar" size={16} color={colors.fieldHint} style={{ marginRight: 10 }} />
            <TextInput accessibilityLabel="Your date of birth, month day year"
              style={s.input} placeholder="Your date of birth (MM/DD/YYYY)" placeholderTextColor={colors.fieldHint}
              value={birthDate} onChangeText={v => { setBirthDate(maskBirthDate(v)); setError(null); }}
              keyboardType="number-pad" maxLength={10}
            />
          </View>
          <Text style={[s.footerText, { marginTop: -8, marginBottom: 8 }]}>
            Enter your own birth date, not your child's. We only use it to check your age and don't save it.
          </Text>
        </>
      )}

      {/* Forgot password — login mode only */}
      {mode === "login" && (
        <PressableDim style={s.forgotLink} onPress={() => { setMode("forgot"); setError(null); setForgotSent(false); }}>
          <Text style={s.forgotText}>Forgot password?</Text>
        </PressableDim>
      )}

      {mode === "register" && (
        <Text style={[s.footerText, { marginTop: 8, marginBottom: 4 }]}>
          By creating an account you agree to the{" "}
          <Text style={{ textDecorationLine: "underline" }} onPress={() => { void openInApp(webUrl("/terms")); }} accessibilityRole="link">Terms and community rules</Text>
          {" "}and the{" "}
          <Text style={{ textDecorationLine: "underline" }} onPress={() => { void openInApp(webUrl("/privacy")); }} accessibilityRole="link">Privacy policy</Text>.
          {" "}RM Roost has no tolerance for objectionable content or abusive riders.
        </Text>
      )}

      <PressableScale
        style={[s.btn, (loading || cantSubmit) && s.btnDisabled]}
        onPress={handleSubmit}
        disabled={loading || cantSubmit}
      >
        {loading
          ? <ActivityIndicator color="#fff" />
          : (
            <>
              <Text style={s.btnText}>{mode === "login" ? "Let's Ride" : "Create Account"}</Text>
              <Feather name="arrow-right" size={18} color="#fff" />
            </>
          )
        }
      </PressableScale>

      <View style={s.footer}>
        <Text style={s.footerText}>
          {mode === "login"
            ? "Use the email you register for races with to see your schedule, laps and results."
            : "Use the email you register for races with. Every rider registered under it, your whole family included, links to this account."}
        </Text>
      </View>
    </>,
  );
}
