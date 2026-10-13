import { useIsRestoring } from "@tanstack/react-query";
import { PersistQueryClientProvider, type PersistQueryClientOptions } from "@tanstack/react-query-persist-client";
import { Stack } from "expo-router";
import { hideAsync, preventAutoHideAsync } from "expo-splash-screen";
import { useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { enableFreeze } from "react-native-screens";
import { StyleSheet, useUnistyles } from "react-native-unistyles";

import { DevTools } from "@/components/dev-tools";
import { useThemeSync } from "@/hooks/use-theme-sync";
import { persister } from "@/lib/persister";
import { CACHE_MAX_AGE, queryClient } from "@/lib/query-client";

void preventAutoHideAsync();
enableFreeze(true);

const persistOptions: Omit<PersistQueryClientOptions, "queryClient"> = {
  persister,
  maxAge: CACHE_MAX_AGE,
  buster: "v1",
  dehydrateOptions: {
    shouldDehydrateQuery: query => query.meta?.persist !== false && query.state.status === "success",
  },
};

export default function RootLayout() {
  return (
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
      <GestureHandlerRootView style={styles.root}>
        <KeyboardProvider statusBarTranslucent navigationBarTranslucent preserveEdgeToEdge>
          <DevTools />
          <RootNavigator />
        </KeyboardProvider>
      </GestureHandlerRootView>
    </PersistQueryClientProvider>
  );
}

function RootNavigator() {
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

const styles = StyleSheet.create({
  root: { flex: 1 },
});
