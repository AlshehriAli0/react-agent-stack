// what: Legend State mutates its initial object, so reset needs a fresh object.
import { observable } from "@legendapp/state";

import { persist } from "@/lib/storage";

export type ThemeMode = "system" | "light" | "dark";

interface SettingsState {
  themeMode: ThemeMode;
  hapticsEnabled: boolean;
}

const initialState = (): SettingsState => ({
  themeMode: "system",
  hapticsEnabled: true,
});

export const settings$ = observable<SettingsState>(initialState());

persist(settings$, "settings");

export const followsSystemTheme$ = observable(() => settings$.themeMode.get() === "system");

export const settingsActions = {
  setThemeMode: (mode: ThemeMode) => {
    settings$.themeMode.set(mode);
  },

  toggleHaptics: () => {
    settings$.hapticsEnabled.set(enabled => !enabled);
  },

  reset: () => {
    settings$.set(initialState());
  },
};
