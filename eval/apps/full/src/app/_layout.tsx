import { useIsRestoring } from "@tanstack/react-query";
import { PersistQueryClientProvider, type PersistQueryClientOptions } from "@tanstack/react-query-persist-client";
import { Stack } from "expo-router";
import { hideAsync, preventAutoHideAsync } from "expo-splash-screen";
import { useEffect } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { enableFreeze } from "react-native-screens";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import { DevTools } from "@/components/dev-tools";
import { KeptReconcileToast } from "@/components/kept";
import { useKeptReconcile } from "@/hooks/use-kept-reconcile";
import { useKeptSync } from "@/hooks/use-kept-sync";
import { useOnlineStatus } from "@/hooks/use-online-status";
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
  useOnlineStatus();
  useKeptSync();
  useKeptReconcile();

  useEffect(() => {
    if (!isRestoring) void hideAsync();
  }, [isRestoring]);

  if (isRestoring) return null;

  return (
    <View style={styles.root}>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.colors.background },
        }}
      >
        <Stack.Screen
          name="kept"
          options={{
            presentation: "formSheet",
            sheetAllowedDetents: [0.6, 1],
            sheetGrabberVisible: true,
            headerShown: false,
          }}
        />
      </Stack>
      <KeptReconcileToast />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
