import { useObserve } from "@legendapp/state/react";
import { Appearance } from "react-native";
import { UnistylesRuntime } from "react-native-unistyles";

import { settings$ } from "@/stores/settings-store";

export const useThemeSync = () => {
  useObserve(() => {
    const mode = settings$.themeMode.get();

    // why: the keyboard, alerts and menus are native and never read the Unistyles theme.
    Appearance.setColorScheme(mode === "system" ? "unspecified" : mode);

    if (mode === "system") {
      UnistylesRuntime.setAdaptiveThemes(true);
      return;
    }

    UnistylesRuntime.setAdaptiveThemes(false);
    UnistylesRuntime.setTheme(mode);
  });
};
