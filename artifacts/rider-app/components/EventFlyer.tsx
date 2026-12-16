import { Feather } from "@expo/vector-icons";
import React, { useState } from "react";
import { Image, Modal, PixelRatio, Text, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PressableDim } from "@/components/PressableDim";
import { PressableScale } from "@/components/PressableScale";
import { useColors } from "@/hooks/useColors";
import type { LoadedImage } from "@/hooks/useLoadedImage";
import { MAX_ZOOM, clampOffset, fitInside, sharpness, zoomOffset, type Size } from "@/lib/imageZoom";

const DOUBLE_TAP_ZOOM = 2.5;

/** The event's flyer on its page (the top of a tall one); a tap opens it full screen. */
export function EventFlyer({ image, eventName }: { image: LoadedImage; eventName: string }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  return (
    <>
      <PressableScale
        onPress={() => setOpen(true)}
        accessibilityRole="imagebutton"
        accessibilityLabel={`Flyer for ${eventName}`}
        accessibilityHint="Opens it full screen"
        style={{
          marginHorizontal: 16, marginBottom: 12, maxHeight: 300, borderRadius: 18, overflow: "hidden",
          backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border,
        }}
      >
        <Image source={{ uri: image.uri }} style={{ width: "100%", aspectRatio: image.width / image.height }} resizeMode="cover" accessibilityIgnoresInvertColors />
        <View style={{
          position: "absolute", right: 10, bottom: 10, flexDirection: "row", alignItems: "center", gap: 6,
          paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: "rgba(0,0,0,0.75)",
        }}>
          <Feather name="maximize-2" size={13} color="#fff" />
          <Text style={{ color: "#fff", fontSize: 13, fontFamily: "Roboto_700Bold" }}>View flyer</Text>
        </View>
      </PressableScale>
      {/* Android's back button closes it (onRequestClose). */}
      <Modal visible={open} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setOpen(false)}>
        <FlyerViewer image={image} eventName={eventName} onClose={() => setOpen(false)} />
      </Modal>
    </>
  );
}

/** Full screen: pinch or double-tap to zoom, drag to move around. */
function FlyerViewer({ image, eventName, onClose }: { image: LoadedImage; eventName: string; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [screen, setScreen] = useState<Size | null>(null);
  const zoom = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);

  const box = screen ?? { width: 1, height: 1 };
  const fitted = fitInside(image, box);
  const sharp = sharpness(image, fitted, PixelRatio.get());
  const { width: w, height: h } = fitted;
  const { width: sw, height: sh } = box;

  const pinch = Gesture.Pinch()
    .onChange(e => {
      const from = zoom.get();
      const to = Math.min(MAX_ZOOM, Math.max(1, from * e.scaleChange));
      zoom.set(to);
      x.set(clampOffset(zoomOffset(x.get(), e.focalX - sw / 2, from, to), w, sw, to));
      y.set(clampOffset(zoomOffset(y.get(), e.focalY - sh / 2, from, to), h, sh, to));
    });
  const pan = Gesture.Pan()
    .averageTouches(true)
    .onChange(e => {
      x.set(clampOffset(x.get() + e.changeX, w, sw, zoom.get()));
      y.set(clampOffset(y.get() + e.changeY, h, sh, zoom.get()));
    });
  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(e => {
      const from = zoom.get();
      const to = from > 1.05 ? 1 : DOUBLE_TAP_ZOOM;
      const move = (v: number) => (reduced ? v : withTiming(v, { duration: 200 }));
      zoom.set(move(to));
      x.set(move(clampOffset(zoomOffset(x.get(), e.x - sw / 2, from, to), w, sw, to)));
      y.set(move(clampOffset(zoomOffset(y.get(), e.y - sh / 2, from, to), h, sh, to)));
    });

  const pictureStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: zoom.get() / sharp }],
  }));

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: "#000" }}>
      <GestureDetector gesture={Gesture.Simultaneous(pinch, pan, doubleTap)}>
        <View
          accessibilityViewIsModal
          style={{ flex: 1, alignItems: "center", justifyContent: "center", overflow: "hidden" }}
          onLayout={e => setScreen({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
        >
          {screen && (
            <Animated.Image
              source={{ uri: image.uri }}
              // Android would otherwise shrink the picture to its on-screen size.
              resizeMethod="scale"
              resizeMode="contain"
              accessible
              accessibilityRole="image"
              accessibilityLabel={`Flyer for ${eventName}`}
              accessibilityIgnoresInvertColors
              style={[{ width: w * sharp, height: h * sharp, flexShrink: 0 }, pictureStyle]}
            />
          )}
        </View>
      </GestureDetector>
      <PressableDim
        onPress={onClose}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel="Close flyer"
        style={{
          position: "absolute", top: insets.top + 12, right: insets.right + 16, flexDirection: "row", alignItems: "center", gap: 6,
          minHeight: 44, paddingHorizontal: 16, borderRadius: 999, backgroundColor: "rgba(36,36,36,0.92)", borderWidth: 1, borderColor: "rgba(255,255,255,0.35)",
        }}
      >
        <Feather name="x" size={20} color="#fff" />
        <Text style={{ color: "#fff", fontSize: 15, fontFamily: "Roboto_700Bold" }}>Close</Text>
      </PressableDim>
    </GestureHandlerRootView>
  );
}
