import { useValue } from "@legendapp/state/react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";

import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { settings$, settingsActions, type ThemeMode } from "@/stores/settings-store";

const MODES: ThemeMode[] = ["system", "light", "dark"];

export function ThemeSwitcher() {
  const mode = useValue(settings$.themeMode);

  return (
    <View style={styles.row}>
      {MODES.map(option => (
        <Pressable
          key={option}
          variant={option === mode ? "primary" : "surface"}
          onPress={() => {
            settingsActions.setThemeMode(option);
          }}
        >
          <Text variant="label" tone={option === mode ? "inverted" : "muted"}>
            {option}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create(theme => ({
  row: {
    flexDirection: "row",
    gap: theme.space.sm,
  },
}));
