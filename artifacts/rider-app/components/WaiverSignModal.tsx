import { Feather } from "@expo/vector-icons";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Modal, PanResponder, Platform, ScrollView, StyleSheet, StatusBar, Text, TextInput, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { PdfPage } from "@/components/PdfViewer";
import { PressableDim } from "@/components/PressableDim";
import { PressableScale } from "@/components/PressableScale";
import { useColors } from "@/hooks/useColors";
import { NETWORK_ERROR_MESSAGE } from "@/lib/friendlyErrors";
import { addPoint, isSignature, strokesPath, type SignatureDrawing } from "@/lib/signature";

// The liability waiver, brought up full screen: read it, then sign it with a
// finger. It's saved on "Sign and save", before the rider can move on.

export interface WaiverSigning {
  signerName: string;
  asGuardian: boolean;
  drawing: SignatureDrawing;
}

interface Props {
  visible: boolean;
  text: string | null | undefined;
  pdfUrl: string | null | undefined;
  riderName: string;
  /** Under 18: only a parent or guardian can sign. */
  minor: boolean;
  onClose: () => void;
  /** Saves the signature; throws with a message to show when it can't. */
  onSave: (w: WaiverSigning) => Promise<void>;
}

const INK = "#111827";
const PAD_HEIGHT = 190;
const sameName = (a: string, b: string) => a.trim().toLowerCase().replace(/\s+/g, " ") === b.trim().toLowerCase().replace(/\s+/g, " ");

/** A finished signature, on white so it reads in dark mode too. */
export function SignatureImage({ drawing, height }: { drawing: SignatureDrawing; height: number }) {
  return (
    <View style={{ height, backgroundColor: "#fff", borderRadius: 10, padding: 6 }} accessible accessibilityRole="image" accessibilityLabel="Your signature">
      <Svg width="100%" height="100%" viewBox={`0 0 ${drawing.width} ${drawing.height}`}>
        <Path d={strokesPath(drawing.strokes)} stroke={INK} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

export function WaiverSignModal(props: Props) {
  return (
    <Modal visible={props.visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={props.onClose}>
      {/* A modal is its own window on Android: it needs its own safe-area insets. */}
      <SafeAreaProvider>{props.visible ? <SignBody {...props} /> : null}</SafeAreaProvider>
    </Modal>
  );
}

function SignBody({ text, pdfUrl, riderName, minor, onClose, onSave }: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [stage, setStage] = useState<"read" | "sign">("read");
  const [shown, setShown] = useState(!pdfUrl);
  const [asGuardian, setAsGuardian] = useState(minor);
  // A minor's waiver is signed by a parent or guardian, so the child's name isn't offered.
  const [name, setName] = useState(minor ? "" : riderName);
  const [consent, setConsent] = useState(false);
  const [strokes, setStrokes] = useState<number[][]>([]);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [drawingNow, setDrawingNow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sizeRef = useRef(size);
  useEffect(() => { sizeRef.current = size; }, [size]);
  const origin = useRef({ x: 0, y: 0 });
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onStartShouldSetPanResponderCapture: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: e => {
      const { pageX, pageY, locationX, locationY } = e.nativeEvent;
      // Measured from the page: locationX jumps when a finger slides off the pad.
      origin.current = { x: pageX - locationX, y: pageY - locationY };
      setDrawingNow(true);
      setError(null);
      setStrokes(prev => [...prev, addPoint([], locationX, locationY, sizeRef.current)]);
    },
    onPanResponderMove: e => {
      const x = e.nativeEvent.pageX - origin.current.x;
      const y = e.nativeEvent.pageY - origin.current.y;
      setStrokes(prev => prev.length ? [...prev.slice(0, -1), addPoint(prev[prev.length - 1], x, y, sizeRef.current)] : prev);
    },
    onPanResponderRelease: () => setDrawingNow(false),
    onPanResponderTerminate: () => setDrawingNow(false),
  }), []);

  const guardian = asGuardian || minor;
  const signed = isSignature(strokes, size.width);

  const save = async () => {
    const signerName = name.trim();
    if (!signerName) { setError(guardian ? "Enter the parent or guardian's full legal name." : "Enter your full legal name."); return; }
    if (!signed) { setError("Sign your name with your finger in the box."); return; }
    if (!consent) { setError("Check the box to agree to sign electronically."); return; }
    setSaving(true);
    setError(null);
    try {
      await onSave({ signerName, asGuardian: guardian, drawing: { width: size.width, height: size.height, strokes } });
    } catch (e: any) {
      setError(e instanceof TypeError ? NETWORK_ERROR_MESSAGE : (e?.message ?? "Your signature didn't save. Try again."));
      setSaving(false);
    }
  };

  const toggleGuardian = () => {
    const on = !asGuardian;
    setAsGuardian(on);
    // The filled-in name was the rider's own: a guardian types theirs.
    if (on && sameName(name, riderName)) setName("");
    if (!on && !name.trim()) setName(riderName);
    setError(null);
  };

  const body = { fontSize: 14, lineHeight: 21, color: colors.foreground, fontFamily: "Roboto_400Regular" } as const;
  const round = { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.control, alignItems: "center", justifyContent: "center" } as const;
  const check = (on: boolean, onPress: () => void, label: string) => (
    <PressableDim onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={{ flexDirection: "row", alignItems: "flex-start", gap: 10, paddingVertical: 10 }}>
      <Feather name={on ? "check-square" : "square"} size={22} color={on ? colors.accentText : colors.mutedForeground} />
      <Text style={[body, { flex: 1 }]}>{label}</Text>
    </PressableDim>
  );
  const primary = (label: string, onPress: () => void, off = false) => (
    <PressableScale disabled={off || saving} onPress={onPress} accessibilityRole="button" accessibilityState={{ disabled: off || saving }}
      style={{ backgroundColor: colors.primary, borderRadius: 999, paddingVertical: 15, alignItems: "center", opacity: off ? 0.5 : 1 }}>
      {saving ? <ActivityIndicator color={colors.primaryForeground} /> : <Text style={{ color: colors.primaryForeground, fontSize: 16, fontFamily: "Roboto_700Bold" }}>{label}</Text>}
    </PressableScale>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: Math.max(insets.top, Platform.OS === "android" ? StatusBar.currentHeight ?? 24 : 0) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, backgroundColor: colors.chrome }}>
        {stage === "sign" ? (
          <PressableDim disabled={saving} onPress={() => { setStage("read"); setError(null); }} hitSlop={10} accessibilityLabel="Back to the waiver" style={[round, { backgroundColor: colors.primary }]}>
            <Feather name="arrow-left" size={18} color={colors.onMark} />
          </PressableDim>
        ) : null}
        <Text style={{ flex: 1, fontSize: 16, color: colors.onChrome, fontFamily: "Barlow_600SemiBold", textTransform: "uppercase" }} numberOfLines={1}>{stage === "read" ? "Liability waiver" : "Sign the waiver"}</Text>
        <PressableDim disabled={saving} onPress={onClose} hitSlop={10} accessibilityLabel="Close without signing" style={round}>
          <Feather name="x" size={18} color={colors.onControl} />
        </PressableDim>
      </View>

      {/* Kept mounted while signing, so going back doesn't load the document again. */}
      <View style={{ flex: 1, display: stage === "read" ? "flex" : "none" }}>
        {pdfUrl ? (
          <>
            {text ? (
              <ScrollView style={{ maxHeight: 160, flexGrow: 0 }} contentContainerStyle={{ padding: 16 }}><Text style={body}>{text}</Text></ScrollView>
            ) : null}
            <PdfPage url={pdfUrl} onShown={() => setShown(true)} />
          </>
        ) : (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16 }}>
            <Text style={body}>{text || "This event's waiver isn't set up yet. Contact the organizer."}</Text>
          </ScrollView>
        )}
      </View>

      {/* Also kept mounted: rereading the waiver doesn't erase the signature. */}
      <ScrollView style={{ flex: 1, display: stage === "sign" ? "flex" : "none" }} contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled" scrollEnabled={!drawingNow}>
        {minor
          ? <Text style={[body, { marginBottom: 12 }]}>{riderName || "This rider"} is under 18, so a parent or guardian signs here.</Text>
          : check(asGuardian, toggleGuardian, `I'm signing as parent or guardian of ${riderName || "this rider"}`)}
        <Text style={[body, { fontFamily: "Roboto_700Bold", marginTop: 6, marginBottom: 6 }]}>{guardian ? "Parent or guardian's full legal name" : "Your full legal name"}</Text>
        <TextInput value={name} onChangeText={v => { setName(v); setError(null); }} autoCapitalize="words" autoCorrect={false} maxLength={120} returnKeyType="done" accessibilityLabel="Full legal name"
          style={{ borderRadius: 999, paddingHorizontal: 16, paddingVertical: 12, fontSize: 16, color: colors.fieldInk, backgroundColor: colors.field, fontFamily: "Roboto_400Regular" }} />

        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 18, marginBottom: 6 }}>
          <Text style={[body, { flex: 1, fontFamily: "Roboto_700Bold" }]}>Sign with your finger</Text>
          {strokes.length ? (
            <PressableDim onPress={() => { setStrokes([]); setError(null); }} hitSlop={12} accessibilityRole="button"><Text style={{ color: colors.accentText, fontSize: 14, fontFamily: "Roboto_700Bold" }}>Clear</Text></PressableDim>
          ) : null}
        </View>
        <View
          {...pan.panHandlers}
          testID="signature-pad"
          accessible
          accessibilityLabel={signed ? "Signature box, signed" : "Signature box. Draw your signature with your finger."}
          onLayout={e => {
            const { width, height } = e.nativeEvent.layout;
            if (!width) return; // hidden while reading
            // Turned or resized: the old strokes no longer fit the box.
            if (sizeRef.current.width && Math.abs(width - sizeRef.current.width) > 1) setStrokes([]);
            setSize({ width, height });
          }}
          style={{ height: PAD_HEIGHT, backgroundColor: "#fff", borderRadius: 10, borderWidth: 1.5, borderColor: signed ? colors.success : colors.border, overflow: "hidden" }}
        >
          <View pointerEvents="none" style={{ position: "absolute", left: 20, right: 20, bottom: 44, borderBottomWidth: 1, borderBottomColor: "#9CA3AF" }} />
          {strokes.length ? null : (
            <View pointerEvents="none" style={{ position: "absolute", left: 20, bottom: 20 }}><Text style={{ color: "#6B7280", fontSize: 12, fontFamily: "Roboto_400Regular" }}>Sign here</Text></View>
          )}
          {size.width ? (
            <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
              <Svg width={size.width} height={size.height}>
                <Path d={strokesPath(strokes)} stroke={INK} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </Svg>
            </View>
          ) : null}
        </View>
        <View style={{ marginTop: 8 }}>
          {check(consent, () => { setConsent(c => !c); setError(null); }, "I've read the waiver and agree to sign it electronically. A copy is emailed to me.")}
        </View>
      </ScrollView>

      <View style={{ padding: 16, paddingBottom: insets.bottom + 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, backgroundColor: colors.card, gap: 10 }}>
        {error ? <Text accessibilityLiveRegion="polite" style={{ color: colors.errorText, backgroundColor: colors.errorFill, borderRadius: 6, padding: 10, overflow: "hidden", fontSize: 14, fontFamily: "Roboto_700Bold" }}>{error}</Text> : null}
        {stage === "read" ? primary("Continue to sign", () => setStage("sign"), !shown || (!pdfUrl && !text)) : primary("Sign and save", () => void save())}
      </View>
    </View>
  );
}
