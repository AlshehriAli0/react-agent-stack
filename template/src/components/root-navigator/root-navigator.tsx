import { useIsRestoring } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { hideAsync } from "expo-splash-screen";
import { useEffect } from "react";
import { useUnistyles } from "react-native-unistyles";

import { useThemeSync } from "@/hooks/use-theme-sync";

export function RootNavigator() {
  const { theme } = useUnistyles();
  const isRestoring = useIsRestoring();

  useThemeSync();

  useEffect(() => {
    if (!isRestoring) void hideAsync();
  }, [isRestoring]);

  if (isRestoring) return null;

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.colors.background },
      }}
    />
  );
}
