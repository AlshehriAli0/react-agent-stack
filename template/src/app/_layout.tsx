import { PersistQueryClientProvider, type PersistQueryClientOptions } from "@tanstack/react-query-persist-client";
import { preventAutoHideAsync } from "expo-splash-screen";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { enableFreeze } from "react-native-screens";
import { StyleSheet } from "react-native-unistyles";

import { DevTools } from "@/components/dev-tools";
import { RootNavigator } from "@/components/root-navigator";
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

const styles = StyleSheet.create({
  root: { flex: 1 },
});
