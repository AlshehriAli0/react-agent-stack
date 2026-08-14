import { useValue } from "@legendapp/state/react";
import { SymbolView } from "expo-symbols";
import type { StyleProp, ViewStyle } from "react-native";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import { Pressable } from "@/components/ui/pressable";
import { kept$, keptActions, type KeptItem } from "@/stores/kept-store";

interface KeptHeartButtonProps {
  item: KeptItem;
  size?: number;
  style?: StyleProp<ViewStyle>;
}

// why: every place a product renders — a grid tile, a list row, a related
// card, the detail screen — mounts one of these against the same `item.id`,
// so keeping or unkeeping it anywhere updates every one of them at once: they
// all read the same store, narrowed to the one boolean each of them draws.
export function KeptHeartButton({ item, size = 20, style }: KeptHeartButtonProps) {
  const { theme } = useUnistyles();
  const isKept = useValue(() => kept$.items.get().some(existing => existing.id === item.id));

  return (
    <Pressable
      variant="ghost"
      onPress={() => {
        keptActions.toggle(item);
      }}
      hitSlop={8}
      style={[styles.button, style]}
    >
      <SymbolView
        name={{ ios: isKept ? "heart.fill" : "heart", android: isKept ? "favorite" : "favorite_border" }}
        tintColor={isKept ? theme.colors.danger : theme.colors.textMuted}
        size={size}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    paddingVertical: 0,
    paddingHorizontal: 0,
    backgroundColor: "transparent",
  },
});
