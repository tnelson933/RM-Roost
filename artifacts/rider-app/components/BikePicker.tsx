/**
 * Pick a bike by year, then make, then model from RM Roost's bike library, or
 * type one that isn't in it (the server then asks RM Roost to add it). Rules:
 * @workspace/pricing/bikeLibrary, shared with the website.
 */
import { Feather } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { bikeMakes, bikeModels, bikeYears, type BikeChoice, type LibraryBike } from "@workspace/pricing/bikeLibrary";
import React, { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, Text, TextInput, View } from "react-native";

import { BrandButton, BrandSheet } from "@/components/BrandSheet";
import { useRiderAuth } from "@/context/AuthContext";
import { useColors } from "@/hooks/useColors";

type Step = "year" | "make" | "model";
type Row = { header: string } | { option: string };

const STEPS: Array<{ key: Step; label: string }> = [
  { key: "year", label: "Year" }, { key: "make", label: "Make" }, { key: "model", label: "Model" },
];

export function BikePicker({ value, onChange, disabled }: { value: BikeChoice; onChange: (next: BikeChoice) => void; disabled?: boolean }) {
  const colors = useColors();
  const { riderFetch } = useRiderAuth();
  const [step, setStep] = useState<Step | null>(null);
  // The closing sheet keeps its last list while it slides away.
  const [shown, setShown] = useState<Step>("year");
  const open = (s: Step) => { setShown(s); setStep(s); };

  const library = useQuery({
    queryKey: ["bike-library"],
    queryFn: async (): Promise<LibraryBike[]> => {
      const r = await riderFetch("/api/rider/bike-library");
      if (!r.ok) throw new Error(`Bike list error ${r.status}`);
      return (await r.json()).bikes ?? [];
    },
    staleTime: 10 * 60_000,
  });
  const bikes = library.data ?? [];

  const input = {
    borderWidth: 2, borderColor: colors.outline, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10, minHeight: 44,
    fontSize: 15, backgroundColor: colors.field, color: colors.fieldInk, fontFamily: "Roboto_400Regular",
  } as const;
  const link = (label: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({ pressed }) => ({ minHeight: 44, justifyContent: "center", opacity: pressed ? 0.6 : 1 })}>
      <Text style={{ fontSize: 14, color: colors.foreground, fontFamily: "Roboto_700Bold", textDecorationLine: "underline" }}>{label}</Text>
    </Pressable>
  );

  if (value.notListed) {
    return (
      <View style={{ gap: 8 }}>
        <Text style={{ fontSize: 14, color: colors.mutedForeground, fontFamily: "Roboto_400Regular" }}>
          Type your bike. It saves right away, and we'll look at adding it to the list.
        </Text>
        <TextInput accessibilityLabel="Bike year" placeholder="Year (e.g. 2024)" placeholderTextColor={colors.fieldHint} style={input}
          keyboardType="number-pad" maxLength={4} editable={!disabled} value={value.year} onChangeText={v => onChange({ ...value, year: v.replace(/\D/g, "") })} />
        <TextInput accessibilityLabel="Bike make" placeholder="Make (e.g. KTM)" placeholderTextColor={colors.fieldHint} style={input}
          autoCorrect={false} autoCapitalize="words" maxLength={60} editable={!disabled} value={value.make} onChangeText={v => onChange({ ...value, make: v })} />
        <TextInput accessibilityLabel="Bike model" placeholder="Model (e.g. 450 SX-F)" placeholderTextColor={colors.fieldHint} style={input}
          autoCorrect={false} autoCapitalize="characters" maxLength={60} editable={!disabled} value={value.model} onChangeText={v => onChange({ ...value, model: v })} />
        {link("Pick from the list instead", () => onChange({ year: "", make: "", model: "", notListed: false }))}
      </View>
    );
  }

  const year = Number(value.year);
  const toRows = (options: string[]): Row[] => options.map(option => ({ option }));
  let rows: Row[];
  if (shown === "year") rows = toRows(bikeYears(bikes).map(String));
  else if (shown === "make") rows = value.year ? toRows(bikeMakes(bikes, year)) : [];
  else {
    const groups = value.year && value.make ? bikeModels(bikes, year, value.make) : [];
    rows = groups.length === 1 ? toRows(groups[0].models) : groups.flatMap(g => [{ header: `${g.category}s` }, ...toRows(g.models)]);
  }

  // Each pick opens the next question; changing an earlier answer clears the later ones.
  const pick = (option: string) => {
    if (shown === "year") { onChange({ year: option, make: "", model: "", notListed: false }); setShown("make"); setStep("make"); }
    else if (shown === "make") { onChange({ ...value, make: option, model: "" }); setShown("model"); setStep("model"); }
    else { onChange({ ...value, model: option }); setStep(null); }
  };
  const notShown = () => { setStep(null); onChange({ ...value, notListed: true }); };
  const ready = (s: Step) => s === "year" || (s === "make" ? !!value.year : !!value.year && !!value.make);

  return (
    <View style={{ gap: 8 }}>
      {STEPS.map(({ key, label }) => (
        <Pressable key={key} disabled={disabled || !ready(key)} onPress={() => open(key)} accessibilityRole="button"
          accessibilityLabel={`Bike ${label.toLowerCase()}, ${value[key] || "not chosen"}`} accessibilityState={{ disabled: disabled || !ready(key) }}
          style={({ pressed }) => ({ ...input, flexDirection: "row", alignItems: "center", gap: 8, opacity: !ready(key) ? 0.5 : pressed ? 0.7 : 1 })}>
          <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, fontFamily: value[key] ? "Roboto_700Bold" : "Roboto_400Regular", color: value[key] ? colors.fieldInk : colors.fieldHint }}>
            {value[key] || label}
          </Text>
          <Feather name="chevron-down" size={16} color={colors.fieldHint} />
        </Pressable>
      ))}
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        {link("Bike not shown? Type it in", notShown)}
        {value.year || value.make || value.model ? link("Clear", () => onChange({ year: "", make: "", model: "", notListed: false })) : null}
      </View>

      <BrandSheet visible={step !== null} onClose={() => setStep(null)} scrollable maxHeight="75%"
        title={`Choose the ${shown}`} subtitle={shown === "year" ? undefined : [value.year, shown === "model" ? value.make : ""].filter(Boolean).join(" ")}>
        <FlatList
          key={shown}
          data={rows}
          keyExtractor={r => ("header" in r ? `h-${r.header}` : r.option)}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 12 }}
          ListEmptyComponent={library.isLoading ? <ActivityIndicator style={{ marginVertical: 24 }} color={colors.foreground} /> : (
            <View style={{ gap: 12, paddingVertical: 12 }}>
              <Text style={{ fontSize: 15, color: colors.foreground, fontFamily: "Roboto_400Regular" }}>
                {library.isError ? "The bike list didn't load. Check your connection and try again." : "No bikes to show here."}
              </Text>
              {library.isError ? <View style={{ flexDirection: "row" }}><BrandButton label="Try again" loading={library.isFetching} onPress={() => void library.refetch()} /></View> : null}
            </View>
          )}
          renderItem={({ item }) => "header" in item ? (
            <Text accessibilityRole="header" style={{ fontSize: 12, color: colors.mutedForeground, fontFamily: "Roboto_700Bold", textTransform: "uppercase", letterSpacing: 0.6, marginTop: 14, marginBottom: 4 }}>{item.header}</Text>
          ) : (
            <Pressable accessibilityRole="button" accessibilityState={{ selected: value[shown] === item.option }} onPress={() => pick(item.option)}
              style={({ pressed }) => ({ minHeight: 48, flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderBottomColor: colors.border, opacity: pressed ? 0.6 : 1 })}>
              <Text style={{ flex: 1, fontSize: 17, color: colors.foreground, fontFamily: "Roboto_500Medium" }}>{item.option}</Text>
              {value[shown] === item.option ? <Feather name="check" size={18} color={colors.foreground} /> : null}
            </Pressable>
          )}
          ListFooterComponent={
            <Pressable accessibilityRole="button" onPress={notShown} style={({ pressed }) => ({ minHeight: 52, justifyContent: "center", opacity: pressed ? 0.6 : 1 })}>
              <Text style={{ fontSize: 15, color: colors.foreground, fontFamily: "Roboto_700Bold", textDecorationLine: "underline" }}>Bike not shown</Text>
            </Pressable>
          }
        />
      </BrandSheet>
    </View>
  );
}
