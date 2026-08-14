import { useValue } from "@legendapp/state/react";
import { useEffect } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Banner } from "@/components/status";
import { keptReconcileNotice$ } from "@/stores/kept-store";

const VISIBLE_MS = 4000;

// why: mounted once at the root so the person is told what launch
// reconciliation decided no matter which screen they land on — a message
// tucked inside the kept sheet would never be seen by someone who never opens it.
export function KeptReconcileToast() {
  const notice = useValue(keptReconcileNotice$);

  useEffect(() => {
    if (notice === null) return undefined;
    const timeout = setTimeout(() => {
      keptReconcileNotice$.set(null);
    }, VISIBLE_MS);
    return () => {
      clearTimeout(timeout);
    };
  }, [notice]);

  if (notice === null) return null;

  return (
    <View style={styles.container} pointerEvents="none">
      <Banner tone="muted">{notice}</Banner>
    </View>
  );
}

const styles = StyleSheet.create((_theme, rt) => ({
  container: {
    position: "absolute",
    top: rt.insets.top,
    left: 0,
    right: 0,
    zIndex: 50,
  },
}));
