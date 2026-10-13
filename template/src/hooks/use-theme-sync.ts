import { useObserve } from "@legendapp/state/react";
import { UnistylesRuntime } from "react-native-unistyles";

import { settings$ } from "@/stores/settings-store";

export const useThemeSync = () => {
  useObserve(() => {
    const mode = settings$.themeMode.get();

    if (mode === "system") {
      UnistylesRuntime.setAdaptiveThemes(true);
      return;
    }

    UnistylesRuntime.setAdaptiveThemes(false);
    UnistylesRuntime.setTheme(mode);
  });
};
