import { observable } from "@legendapp/state";
import { persist } from "@/lib/storage";

export type ThemeMode = "system" | "light" | "dark";

interface SettingsState {
  themeMode: ThemeMode;
  hapticsEnabled: boolean;
}

// why: `observable()` takes ownership of the object it is given, so a shared
// module-level constant becomes the store's own state and every write mutates it.
// Passing that same constant to `reset()` makes reset a silent no-op.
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
