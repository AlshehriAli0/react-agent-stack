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

    // why: while adaptive themes are on, setTheme is overridden the next time the
    // system appearance changes, so it has to be turned off first.
    UnistylesRuntime.setAdaptiveThemes(false);
    UnistylesRuntime.setTheme(mode);
  });
};
