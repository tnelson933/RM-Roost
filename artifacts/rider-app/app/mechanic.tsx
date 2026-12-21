import { Feather } from "@expo/vector-icons";
import { PressableDim } from "@/components/PressableDim";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useRef } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DirtBackground } from "@/components/DirtBackground";
import { GlassBlur } from "@/components/GlassBlur";
import { useColors } from "@/hooks/useColors";
import { useRiderAuth } from "@/context/AuthContext";
import { useRockyChat, type ChatMessage } from "@/context/RockyChatContext";
import { resolveFollowUpChips } from "@/utils/rockyFollowUps";
import { goBack } from "@/lib/navigation";
import { ROCKY_QUICK_QUESTIONS, RockyAvatar } from "@/components/RockyAvatar";
import { ROCKY_HINT_PENDING_KEY, ROCKY_INTRO_SEEN_KEY } from "@/components/RockyLauncher";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { openInApp } from "@/lib/inAppBrowser";
import { riderBikeLabel } from "@/lib/bike";

const ACCENT = "#B30000";

// A link stops before closing punctuation, so "…/shop." opens /shop (QA APP-X10).
const URL_REGEX = /(https?:\/\/[^\s<>()"']*[^\s<>()"'.,;:!?])/g;

/** Rocky is asked for plain text; this strips any Markdown that slips through (QA APP-X07). */
function plainText(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s*[-*]\s+/gm, "• ");
}

// ─── Linked text — renders URLs as tappable links ─────────────────────────────

function LinkedText({
  text,
  textStyle,
  linkColor,
}: {
  text: string;
  textStyle: object;
  linkColor: string;
}) {
  const parts = text.split(URL_REGEX);
  return (
    <Text style={textStyle}>
      {parts.map((part, i) => {
        if (URL_REGEX.test(part)) {
          URL_REGEX.lastIndex = 0;
          return (
            <Text
              key={i}
              style={{ color: linkColor, textDecorationLine: "underline" }}
              onPress={() => void openInApp(part)}
              accessibilityRole="link"
            >
              {part}
            </Text>
          );
        }
        return <React.Fragment key={i}>{part}</React.Fragment>;
      })}
    </Text>
  );
}

// ─── Message bubble ───────────────────────────────────────────────────────────

function MessageBubble({ msg, colors }: { msg: ChatMessage; colors: ReturnType<typeof useColors> }) {
  const isUser = msg.role === "user";
  return (
    <View style={[
      styles.bubbleRow,
      isUser ? styles.bubbleRowRight : styles.bubbleRowLeft,
    ]}>
      {!isUser && (
        <View style={[styles.avatar, { ...colors.tintFill(ACCENT, "22"), borderColor: colors.tint(ACCENT, "44") }]}>
          <Feather name="tool" size={14} color={colors.onMark} />
        </View>
      )}
      <View style={[
        styles.bubble,
        isUser
          ? { backgroundColor: ACCENT, maxWidth: "78%" }
          : { backgroundColor: colors.cardOverlay, borderWidth: 2, ...colors.glassEdge, maxWidth: "82%" },
      ]}><GlassBlur />
        <LinkedText
          text={isUser ? msg.content : plainText(msg.content)}
          textStyle={[
            styles.bubbleText,
            { color: isUser ? "#fff" : colors.foreground, fontFamily: "Roboto_400Regular" },
          ]}
          linkColor={isUser ? "#ffd0d6" : colors.accentText}
        />
      </View>
    </View>
  );
}

// ─── Typing indicator ─────────────────────────────────────────────────────────

function TypingIndicator({ colors }: { colors: ReturnType<typeof useColors> }) {
  return (
    <View style={[styles.bubbleRow, styles.bubbleRowLeft]}>
      <View style={[styles.avatar, { ...colors.tintFill(ACCENT, "22"), borderColor: colors.tint(ACCENT, "44") }]}>
        <Feather name="tool" size={14} color={colors.onMark} />
      </View>
      <View style={[styles.bubble, { backgroundColor: colors.cardOverlay, borderWidth: 2, ...colors.glassEdge }]}><GlassBlur />
        <ActivityIndicator size="small" color={colors.accentText} />
      </View>
    </View>
  );
}

const ROCKY_DISCLAIMER =
  "Rocky's advice is for information only. Check your owner's manual, and use a qualified mechanic for safety-critical repairs.";

// ─── Memory panel ─────────────────────────────────────────────────────────────

function MemoryPanel({
  colors,
  memory,
  onClear,
}: {
  colors: ReturnType<typeof useColors>;
  memory: string[];
  onClear: () => void;
}) {
  const [expanded, setExpanded] = React.useState(false);
  const [confirmingClear, setConfirmingClear] = React.useState(false);

  function handleClearPress() {
    if (confirmingClear) {
      onClear();
      setConfirmingClear(false);
      setExpanded(false);
    } else {
      setConfirmingClear(true);
      setTimeout(() => setConfirmingClear(false), 3000);
    }
  }

  return (
    <View style={[styles.memoryContainer, { backgroundColor: colors.cardOverlay, ...colors.glassEdge }]}>
      <GlassBlur />
      {/* Header row — always visible */}
      <Pressable accessibilityRole="button"
        onPress={() => setExpanded((v) => !v)}
        style={({ pressed }) => [styles.memoryHeader, { opacity: pressed ? 0.7 : 1 }]}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: colors.chip, alignItems: "center", justifyContent: "center" }}>
            <Feather name="cpu" size={14} color={colors.onChip} />
          </View>
          <Text style={{ fontSize: 14, fontFamily: "Roboto_700Bold", color: colors.foreground }}>
            Rocky's Memory
          </Text>
          {memory.length > 0 && (
            <View style={[styles.memoryBadge, { backgroundColor: ACCENT }]}>
              <Text style={{ fontSize: 11, color: colors.onMark, fontFamily: "Roboto_700Bold" }}>{memory.length}</Text>
            </View>
          )}
        </View>
        <Feather
          name={expanded ? "chevron-up" : "chevron-down"}
          size={18}
          color={colors.mutedForeground}
        />
      </Pressable>

      {/* Expanded content */}
      {expanded && (
        <View style={styles.memoryBody}>
          {memory.length === 0 ? (
            <Text style={[styles.memoryEmpty, { color: colors.mutedForeground }]}>
              No memory yet — Rocky will learn from your conversations over time.
            </Text>
          ) : (
            <ScrollView keyboardShouldPersistTaps="handled"
              style={{ maxHeight: 180 }}
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
            >
              {memory.map((entry, i) => (
                <View
                  key={i}
                  style={[
                    styles.memoryEntry,
                    {
                      borderColor: colors.border,
                      borderBottomWidth: i < memory.length - 1 ? StyleSheet.hairlineWidth : 0,
                    },
                  ]}
                >
                  <Feather name="bookmark" size={11} color={colors.mutedForeground} style={{ marginTop: 2, flexShrink: 0 }} />
                  <Text style={[styles.memoryEntryText, { color: colors.foreground }]}>{entry}</Text>
                </View>
              ))}
            </ScrollView>
          )}

          {/* Clear memory button */}
          <Pressable accessibilityRole="button"
            onPress={handleClearPress}
            style={({ pressed }) => [
              styles.clearMemoryBtn,
              {
                backgroundColor: confirmingClear ? colors.errorFill : colors.muted,
                borderColor: confirmingClear ? "#FECACA" : colors.outline,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <Feather name="trash-2" size={13} color={confirmingClear ? colors.errorText : colors.mutedForeground} />
            <Text
              style={[
                styles.clearMemoryLabel,
                { color: confirmingClear ? colors.errorText : colors.mutedForeground },
              ]}
            >
              {confirmingClear ? "Tap again to confirm" : "Clear memory"}
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function MechanicScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { activeProfiles, bikeInfoMap } = useRiderAuth();
  const { messages, isTyping, error, setError, inputText, setInputText, sendMessage, clearChat, memory, clearMemory, suggestedFollowUps } = useRockyChat();
  // First-run intro: Rocky opens himself once and explains what he does
  const { intro } = useLocalSearchParams<{ intro?: string }>();
  const [showIntro, setShowIntro] = React.useState(intro === "1");
  useEffect(() => {
    if (intro === "1") void AsyncStorage.setItem(ROCKY_INTRO_SEEN_KEY, "1");
  }, [intro]);

  function minimize() {
    if (showIntro) void AsyncStorage.setItem(ROCKY_HINT_PENDING_KEY, "1");
    goBack(router);
  }

  const primaryProfile = activeProfiles[0] ?? null;
  const bikeStr = riderBikeLabel(primaryProfile);
  const storedInfo = primaryProfile ? (bikeInfoMap[primaryProfile.id] ?? {}) : {};

  const listRef = useRef<FlatList>(null);

  const lastUser = [...messages].reverse().find(m => m.role === "user");
  const lastAssistant = [...messages].reverse().find(m => m.role === "assistant");
  const showFollowUpChips = !isTyping && !!lastUser && !!lastAssistant;
  const followUpChips = showFollowUpChips
    ? resolveFollowUpChips(suggestedFollowUps, lastUser!.content)
    : [];

  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
    }
  }, [messages.length, isTyping]);

  function handleSend() {
    void sendMessage();
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.ground }]}>
      <DirtBackground />
      {/* Header */}
      <View style={[styles.header, {
        paddingTop: insets.top + 8,
        backgroundColor: colors.chrome,
        borderBottomColor: colors.outline,
      }]}>
        <Pressable accessibilityRole="button"
          onPress={minimize}
          accessibilityLabel="Minimize Rocky"
          hitSlop={12}
          style={({ pressed }) => ({
            width: 36, height: 36, borderRadius: 18,
            backgroundColor: colors.muted,
            alignItems: "center", justifyContent: "center",
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Feather name="chevron-down" size={20} color={colors.foreground} />
        </Pressable>

        <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <RockyAvatar size={42} />
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text style={{ fontSize: 17, fontWeight: "800", color: colors.onChrome, fontFamily: "Roboto_700Bold" }}>Rocky</Text>
              <View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, ...colors.tintFill(ACCENT, "22"), borderWidth: 2, borderColor: colors.tint(ACCENT, "44") }}>
                <Text style={{ fontSize: 9, fontWeight: "700", color: colors.onMark, fontFamily: "Roboto_700Bold", letterSpacing: 0.8 }}>AI</Text>
              </View>
            </View>
            <Text style={{ fontSize: 11, color: colors.success, fontFamily: "Roboto_500Medium", marginTop: 1 }}>
              {isTyping ? "Rocky is typing…" : "Online · Mechanic & riding coach"}
            </Text>
          </View>
        </View>

        {/* Clear chat button */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear chat"
          // A real confirmation instead of "tap again within 3 seconds" (QA APP-X09).
          onPress={() => {
            Alert.alert("Clear chat?", "This removes the conversation from this phone. Rocky's memory stays.", [
              { text: "Cancel", style: "cancel" },
              { text: "Clear", style: "destructive", onPress: () => void clearChat() },
            ]);
          }}
          hitSlop={12}
          style={({ pressed }) => ({
            height: 36, borderRadius: 16,
            paddingHorizontal: 10,
            backgroundColor: colors.muted,
            alignItems: "center", justifyContent: "center",
            opacity: pressed ? 0.6 : 1,
            flexDirection: "row", gap: 4,
          })}
        >
          <Feather name="trash-2" size={15} color={colors.mutedForeground} />
        </Pressable>
      </View>

      {/* Bike context banner (if bike info set) */}
      {bikeStr.length > 0 && (
        <View style={[styles.contextBanner, { ...colors.tintFill(ACCENT, "10"), borderBottomColor: colors.outline }]}>
          <Feather name="settings" size={11} color={colors.accentText} />
          <Text style={{ fontSize: 11, color: colors.accentText, fontFamily: "Roboto_500Medium" }}>{bikeStr}</Text>
          {storedInfo.rideExperience && (
            <>
              <View style={{ width: 3, height: 3, borderRadius: 2, ...colors.tintFill(ACCENT, "60") }} />
              <Text style={{ fontSize: 11, color: colors.accentText, fontFamily: "Roboto_500Medium", textTransform: "capitalize" }}>{storedInfo.rideExperience}</Text>
            </>
          )}
        </View>
      )}

      {/* First-run intro */}
      {showIntro && (
        <View style={{ marginHorizontal: 16, marginTop: 16, marginBottom: 14, borderRadius: 16, backgroundColor: colors.cardOverlay, ...colors.glassEdge, padding: 22, gap: 16 }}>
          <GlassBlur />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 4 }}>
            <RockyAvatar size={52} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 12, color: colors.accentText, fontFamily: "Barlow_600SemiBold", letterSpacing: 1.2, textTransform: "uppercase" }}>Your new crew chief</Text>
              <Text style={{ fontSize: 22, color: colors.foreground, fontFamily: "Barlow_600SemiBold", textTransform: "uppercase" }}>Meet Rocky</Text>
            </View>
          </View>
          {([
            ["tool", "Bike problems, setup and maintenance: just describe it."],
            ["trending-up", "Riding tips to get faster: starts, corners, ruts, whoops."],
            ["cpu", "Remembers your bike and riding, so advice fits you."],
            ["message-circle", "Minimize me and I'll wait in the corner of every screen."],
          ] as const).map(([icon, text]) => (
            <View key={text} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: colors.chip, alignItems: "center", justifyContent: "center" }}>
                <Feather name={icon} size={14} color={colors.onChip} />
              </View>
              <Text style={{ flex: 1, fontSize: 14, color: colors.foreground, fontFamily: "Roboto_500Medium", lineHeight: 19 }}>{text}</Text>
            </View>
          ))}
          <View style={{ flexDirection: "row", gap: 10, marginTop: 8 }}>
            <Pressable accessibilityRole="button" onPress={minimize} style={({ pressed }) => ({ flex: 1, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", backgroundColor: ACCENT, borderRadius: 999, paddingVertical: 13, opacity: pressed ? 0.85 : 1 })}>
              <Feather name="minimize-2" size={15} color="#fff" />
              <Text style={{ color: "#fff", fontSize: 14, fontFamily: "Barlow_600SemiBold", letterSpacing: 0.8, textTransform: "uppercase" }}>Minimize Rocky</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => setShowIntro(false)} style={({ pressed }) => ({ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.controlInset, borderRadius: 999, paddingVertical: 13, borderWidth: 2, borderColor: colors.outline, opacity: pressed ? 0.85 : 1 })}>
              <Text style={{ color: colors.onControl, fontSize: 14, fontFamily: "Barlow_600SemiBold", letterSpacing: 0.8, textTransform: "uppercase" }}>Ask a question</Text>
            </Pressable>
          </View>
          <Text style={{ fontSize: 11, color: colors.mutedForeground, fontFamily: "Roboto_400Regular", textAlign: "center", lineHeight: 15 }}>
            {ROCKY_DISCLAIMER}
          </Text>
        </View>
      )}

      {/* Disclaimer: inside the intro card while it shows, otherwise its own strip. */}
      {!showIntro && (
        <View style={{ paddingHorizontal: 20, paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: colors.outline, backgroundColor: colors.background }}>
          <Text style={{ fontSize: 10, color: colors.mutedForeground, fontFamily: "Roboto_400Regular", textAlign: "center", lineHeight: 14 }}>
            {ROCKY_DISCLAIMER}
          </Text>
        </View>
      )}

      {/* Rocky's Memory panel */}
      {/* Held back while the intro card is up, so the page is not crowded. */}
      {!showIntro && <MemoryPanel colors={colors} memory={memory} onClear={clearMemory} />}

      {/* Messages */}
      <FlatList keyboardShouldPersistTaps="handled"
        ref={listRef}
        data={messages}
        keyExtractor={item => item.id}
        renderItem={({ item }) => <MessageBubble msg={item} colors={colors} />}
        ListFooterComponent={isTyping ? <TypingIndicator colors={colors} /> : !lastUser && !showIntro ? (
          <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
            <Text style={{ fontSize: 13, color: colors.onGroundMuted, fontFamily: "Barlow_600SemiBold", letterSpacing: 1, textTransform: "uppercase", marginBottom: 12, marginLeft: 2 }}>
              Try asking
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 }}>
              {ROCKY_QUICK_QUESTIONS.map(q => (
                <Pressable accessibilityRole="button"
                  key={q.label}
                  onPress={() => void sendMessage(q.question)}
                  style={({ pressed }) => ({
                    width: "48.5%", flexDirection: "row", alignItems: "center", gap: 8,
                    paddingHorizontal: 12, paddingVertical: 14, borderRadius: 12,
                    backgroundColor: colors.cardOverlay, ...colors.glassEdge, opacity: pressed ? 0.72 : 1,
                  })}
                >
                  <GlassBlur />
                  <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: colors.chip, alignItems: "center", justifyContent: "center" }}>
                    <Feather name={q.icon} size={14} color={colors.onChip} />
                  </View>
                  <Text style={{ flex: 1, fontSize: 12, color: colors.foreground, fontFamily: "Roboto_700Bold" }} numberOfLines={1}>{q.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : undefined}
        contentContainerStyle={{ paddingTop: 20, paddingBottom: 16 }}
        showsVerticalScrollIndicator={false}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
      />

      {/* Error banner */}
      {error && (
        <View style={{ marginHorizontal: 12, marginBottom: 6, padding: 10, borderRadius: 6, backgroundColor: colors.errorFill, flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Feather name="alert-circle" size={14} color={colors.errorText} />
          <Text style={{ flex: 1, fontSize: 12, color: colors.errorText, fontFamily: "Roboto_400Regular" }}>{error}</Text>
          <PressableDim onPress={() => setError(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Dismiss">
            <Feather name="x" size={14} color={colors.errorText} />
          </PressableDim>
        </View>
      )}

      {/* Follow-up chips — AI-suggested when present, keyword fallback otherwise */}
      {showFollowUpChips && followUpChips.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          // Without this a horizontal ScrollView grows to fill spare height and stretches the chips.
          style={{ flexGrow: 0 }}
          contentContainerStyle={[styles.followUpChipsRow, { borderTopColor: colors.outline, alignItems: "center" }]}
          keyboardShouldPersistTaps="handled"
        >
          {followUpChips.map((chip) => (
            <Pressable accessibilityRole="button"
              key={chip.question}
              onPress={() => void sendMessage(chip.question)}
              style={({ pressed }) => [
                styles.followUpChip,
                {
                  backgroundColor: colors.control,
                  borderColor: colors.outline,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              {/* No numberOfLines: on Android a one-line Text in a horizontal row can measure to zero width (QA APP-X08). */}
              <Text style={[styles.followUpChipText, { color: colors.onControl }]}>
                {chip.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      {/* Input bar */}
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={0}
      >
        <View style={[styles.inputBar, {
          paddingBottom: insets.bottom + 8,
          backgroundColor: colors.chrome,
          borderTopColor: colors.outline,
        }]}>
          <TextInput accessibilityLabel="Ask Rocky anything about your bike or riding"
            style={[styles.input, {
              backgroundColor: colors.field,
              color: colors.fieldInk,
              borderColor: colors.outline,
            }]}
            placeholder="Ask Rocky anything about your bike or riding…"
            placeholderTextColor={colors.fieldHint}
            value={inputText}
            onChangeText={setInputText}
            multiline
            maxLength={1000}
            returnKeyType="send"
            onSubmitEditing={handleSend}
            blurOnSubmit={false}
            editable
          />
          <Pressable
            onPress={handleSend}
            accessibilityRole="button"
            accessibilityLabel="Send"
            disabled={!inputText.trim() || isTyping}
            style={({ pressed }) => ({
              width: 42, height: 42, borderRadius: 21,
              backgroundColor: inputText.trim() && !isTyping ? ACCENT : colors.muted,
              alignItems: "center", justifyContent: "center",
              opacity: pressed ? 0.75 : 1,
              borderWidth: 2,
              borderColor: inputText.trim() && !isTyping ? ACCENT : colors.outline,
            })}
          >
            <Feather name="send" size={17} color={inputText.trim() && !isTyping ? "#fff" : colors.mutedForeground} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 16, paddingBottom: 12,
    borderBottomWidth: 2,
    gap: 8,
  },
  contextBanner: {
    flexDirection: "row", alignItems: "center", gap: 6,
    paddingHorizontal: 16, paddingVertical: 7,
    borderBottomWidth: 2,
  },
  memoryContainer: {
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 12,
    borderRadius: 14,
  },
  memoryHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  memoryBadge: {
    borderRadius: 999,
    minWidth: 22,
    alignItems: "center",
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  memoryBody: {
    paddingHorizontal: 14,
    paddingBottom: 14,
    gap: 8,
  },
  memoryEmpty: {
    fontSize: 12,
    fontFamily: "Roboto_400Regular",
    fontStyle: "italic",
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  memoryEntry: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingHorizontal: 2,
    paddingVertical: 10,
  },
  memoryEntryText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: "Roboto_400Regular",
  },
  clearMemoryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 2,
    marginTop: 2,
  },
  clearMemoryLabel: {
    fontSize: 12,
    fontFamily: "Roboto_500Medium",
  },
  bubbleRow: {
    flexDirection: "row", marginHorizontal: 12, marginBottom: 12, alignItems: "flex-end", gap: 8,
  },
  bubbleRowLeft: { justifyContent: "flex-start" },
  bubbleRowRight: { justifyContent: "flex-end" },
  avatar: {
    width: 30, height: 30, borderRadius: 15,
    alignItems: "center", justifyContent: "center",
    borderWidth: 2, flexShrink: 0,
  },
  bubble: {
    borderRadius: 16, padding: 12,
  },
  bubbleText: { fontSize: 14, lineHeight: 20 },
  inputBar: {
    flexDirection: "row", alignItems: "flex-end",
    gap: 10, paddingHorizontal: 12, paddingTop: 10,
    borderTopWidth: 2,
  },
  input: {
    flex: 1, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 10,
    fontSize: 14, lineHeight: 20,
    borderWidth: 2,
    maxHeight: 120, fontFamily: "Roboto_400Regular",
  },
  followUpChipsRow: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 8,
    gap: 8,
    flexDirection: "row",
    borderTopWidth: 2,
  },
  followUpChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 2,
    flexShrink: 0,
  },
  followUpChipText: {
    flexShrink: 0,
    fontSize: 12,
    fontWeight: "600",
    fontFamily: "Roboto_700Bold",
  },
});
