import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { RmCashIcon } from "@/components/RmCashIcon";
import { useRiderAuth } from "@/context/AuthContext";
import palettes from "@/constants/colors";
import { useColors } from "@/hooks/useColors";

// The pill sits on the black header row in both modes, so it always uses the dark palette.
const PILL = palettes.dark;

export function RmCashWidget() {
  const colors = useColors();
  const { isAuthenticated, riderFetch } = useRiderAuth();
  const [balance, setBalance] = useState<number>(0);

  useEffect(() => {
    if (!isAuthenticated) return;

    riderFetch("/api/rider/rm-cash-balance")
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { balance: number } | null) => {
        if (data != null && typeof data.balance === "number") {
          setBalance(data.balance);
        }
      })
      .catch(() => {});
  }, [isAuthenticated, riderFetch]);

  return (
    <View
      style={[
        styles.pill,
        { backgroundColor: PILL.card, borderColor: colors.outline },
      ]}
    >
      <RmCashIcon size={16} color={PILL.rmCash} />
      <Text style={[styles.amount, { color: PILL.rmCash }]}>${balance.toFixed(2)}</Text>
    </View>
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