import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { RmCashIcon } from "@/components/RmCashIcon";
import palettes from "@/constants/colors";
import { useRiderAuth } from "@/context/AuthContext";
import { useColors } from "@/hooks/useColors";

// The pill sits on the black header row in both modes, so it always uses the dark palette.
const PILL = palettes.dark;

/**
 * RM Cash balance chip. Shown only once a rider actually has RM Cash: while
 * monetization is off almost everyone is at $0.00, and a zero chip in every
 * header is noise. Hidden while the balance is loading or unknown too.
 */
export function RmCashWidget({ onPress }: { onPress?: () => void } = {}) {
  const colors = useColors();
  const { isAuthenticated, riderFetch } = useRiderAuth();
  // null until the balance is known: a failed request must not read as "$0.00".
  const [balance, setBalance] = useState<number | null>(null);

  useEffect(() => {
    if (!isAuthenticated) { setBalance(null); return; }

    riderFetch("/api/rider/rm-cash-balance")
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { balance: number } | null) => {
        if (data != null && typeof data.balance === "number") {
          setBalance(data.balance);
        }
      })
      .catch(() => {});
  }, [isAuthenticated, riderFetch]);

  if (balance == null || balance <= 0) return null;
  const amount = `$${balance.toFixed(2)}`;

  const pill = (
    <View
      style={[
        styles.pill,
        { backgroundColor: PILL.card, borderColor: colors.outline },
      ]}
    >
      <RmCashIcon size={16} color={PILL.rmCash} />
      <Text style={[styles.amount, { color: PILL.rmCash }]}>{amount}</Text>
    </View>
  );
  if (!onPress) return pill;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`RM Cash balance, ${amount}`}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
      {pill}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 2,
  },
  amount: {
    fontSize: 15,
    fontWeight: "700",
    fontFamily: "Roboto_700Bold",
    fontVariant: ["tabular-nums"],
    lineHeight: 17,
  },
});
