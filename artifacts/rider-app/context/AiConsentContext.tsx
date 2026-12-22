import AsyncStorage from "@react-native-async-storage/async-storage";
import { Feather } from "@expo/vector-icons";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";

import { BrandButton, BrandSheet, SheetActions } from "@/components/BrandSheet";
import { fonts } from "@/constants/fonts";
import { useRiderAuth } from "@/context/AuthContext";
import { useColors } from "@/hooks/useColors";
import { AI_COMPANY, AI_DATA_SENT, aiConsentKey, consentGiven, consentRecord } from "@/lib/aiConsent";
import { webUrl } from "@/lib/apiBase";
import { openInApp } from "@/lib/inAppBrowser";

interface AiConsent {
  /** The rider said yes (false while loading, or not asked yet). */
  allowed: boolean;
  /** Call before anything goes to the AI: resolves true if they've agreed, asking them first if needed. */
  ensureAllowed: () => Promise<boolean>;
  /** Right now, without asking (for work that follows an answer). */
  isAllowed: () => boolean;
  turnOff: () => Promise<void>;
}

const Ctx = createContext<AiConsent | null>(null);

export function AiConsentProvider({ children }: { children: React.ReactNode }) {
  const { account } = useRiderAuth();
  const accountId = account?.id ?? null;
  const colors = useColors();
  const { height } = useWindowDimensions();
  const [allowed, setAllowed] = useState(false);
  const [asking, setAsking] = useState(false);
  const allowedRef = useRef(false);
  const accountRef = useRef<number | null>(null);
  const waiting = useRef<Array<(yes: boolean) => void>>([]);

  const settle = useCallback((yes: boolean) => {
    setAsking(false);
    const list = waiting.current;
    waiting.current = [];
    // A double tap asks twice; only the last request goes ahead.
    list.forEach((done, i) => done(yes && i === list.length - 1));
  }, []);
  const apply = useCallback((yes: boolean) => { allowedRef.current = yes; setAllowed(yes); }, []);

  // Another account (or signed out): its own answer, and any open question is a no.
  useEffect(() => {
    accountRef.current = accountId;
    apply(false);
    settle(false);
    if (accountId == null) return;
    AsyncStorage.getItem(aiConsentKey(accountId))
      .then(saved => { if (accountRef.current === accountId && consentGiven(saved)) apply(true); })
      .catch(() => {});
  }, [accountId, apply, settle]);

  const ensureAllowed = useCallback(async () => {
    const id = accountRef.current;
    if (id == null) return false;
    if (allowedRef.current) return true;
    // The saved answer may still be loading.
    const saved = await AsyncStorage.getItem(aiConsentKey(id)).catch(() => null);
    if (accountRef.current !== id) return false;
    if (consentGiven(saved)) { apply(true); return true; }
    return new Promise<boolean>(resolve => { waiting.current.push(resolve); setAsking(true); });
  }, [apply]);

  const allow = useCallback(() => {
    const id = accountRef.current;
    if (id == null) { settle(false); return; }
    apply(true);
    // If it can't be saved, they're simply asked again next time.
    AsyncStorage.setItem(aiConsentKey(id), consentRecord(new Date())).catch(() => {});
    settle(true);
  }, [apply, settle]);

  const turnOff = useCallback(async () => {
    apply(false);
    const id = accountRef.current;
    if (id != null) await AsyncStorage.removeItem(aiConsentKey(id));
  }, [apply]);

  const value = useMemo<AiConsent>(
    () => ({ allowed, ensureAllowed, isAllowed: () => allowedRef.current, turnOff }),
    [allowed, ensureAllowed, turnOff],
  );

  const body = { fontSize: 14, lineHeight: 20, color: colors.foreground, fontFamily: fonts.regular } as const;
  return (
    <Ctx.Provider value={value}>
      {children}
      <BrandSheet visible={asking} onClose={() => settle(false)} title="Turn on Rocky's AI?">
        {/* Scrolls on a small phone or with large text, so the buttons always show. */}
        <ScrollView style={{ maxHeight: height * 0.55 }} contentContainerStyle={{ gap: 12 }}>
          <Text style={body}>
            Rocky's answers, training plans and maintenance schedules are written by AI from another company, {AI_COMPANY}. When you use them, we send {AI_COMPANY} what the answer needs:
          </Text>
          <View style={{ gap: 8 }}>
            {AI_DATA_SENT.map(line => (
              <View key={line} style={{ flexDirection: "row", gap: 10 }}>
                <Feather name="check" size={16} color={colors.foreground} style={{ marginTop: 2 }} />
                <Text style={[body, { flex: 1 }]}>{line}</Text>
              </View>
            ))}
          </View>
          <Text style={body}>We don't add your email, phone, address, birth date or location.</Text>
          <Text style={[body, { color: colors.mutedForeground }]}>
            Everything else in the app works without it. You can turn it off anytime in Profile.{" "}
            <Text accessibilityRole="link" style={{ textDecorationLine: "underline" }} onPress={() => { void openInApp(webUrl("/privacy")); }}>Privacy policy</Text>
          </Text>
        </ScrollView>
        <SheetActions>
          <BrandButton label="Not now" variant="secondary" onPress={() => settle(false)} />
          <BrandButton label="Allow" onPress={allow} />
        </SheetActions>
      </BrandSheet>
    </Ctx.Provider>
  );
}

export function useAiConsent(): AiConsent {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAiConsent must be used inside AiConsentProvider");
  return ctx;
}
