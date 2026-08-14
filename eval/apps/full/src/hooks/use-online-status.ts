import { addEventListener as addNetInfoListener } from "@react-native-community/netinfo";
import { focusManager, onlineManager } from "@tanstack/react-query";
import { useEffect } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { isOnline$ } from "@/stores/connectivity-store";

const onAppStateChange = (status: AppStateStatus) => {
  focusManager.setFocused(status === "active");
};

// why: TanStack Query believes it is online permanently until told otherwise —
// see docs/server-state/index.md#offline-and-connectivity. Wiring both
// managers here is what turns a dropped connection into a paused query and a
// resumed one into a refetch, instead of a failed request that retries twice
// and then shows an error nobody can act on.
export const useOnlineStatus = () => {
  useEffect(() => {
    onlineManager.setEventListener(setOnline =>
      addNetInfoListener(state => {
        const online = state.isConnected === true && state.isInternetReachable !== false;
        isOnline$.set(online);
        setOnline(online);
      }),
    );
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", onAppStateChange);
    return () => {
      subscription.remove();
    };
  }, []);
};
