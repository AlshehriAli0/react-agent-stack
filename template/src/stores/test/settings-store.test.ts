import { beforeEach, describe, expect, test } from "bun:test";

import { followsSystemTheme$, settings$, settingsActions } from "@/stores/settings-store";

beforeEach(() => {
  settingsActions.reset();
});

describe("settingsActions", () => {
  test("setThemeMode writes the mode", () => {
    settingsActions.setThemeMode("dark");

    expect(settings$.themeMode.get()).toBe("dark");
  });

  test("toggleHaptics flips the current value rather than setting a constant", () => {
    settingsActions.toggleHaptics();
    expect(settings$.hapticsEnabled.get()).toBe(false);

    settingsActions.toggleHaptics();
    expect(settings$.hapticsEnabled.get()).toBe(true);
  });

  test("reset returns every field to its initial value", () => {
    settingsActions.setThemeMode("light");
    settingsActions.toggleHaptics();

    settingsActions.reset();

    expect(settings$.themeMode.get()).toBe("system");
    expect(settings$.hapticsEnabled.get()).toBe(true);
  });
});

describe("followsSystemTheme$", () => {
  test("is true only while the mode is system", () => {
    expect(followsSystemTheme$.get()).toBe(true);

    settingsActions.setThemeMode("dark");
    expect(followsSystemTheme$.get()).toBe(false);

    settingsActions.setThemeMode("system");
    expect(followsSystemTheme$.get()).toBe(true);
  });
});

describe("store subscriptions", () => {
  test("writing one field does not notify a listener on another", () => {
    let hapticsNotifications = 0;
    const stop = settings$.hapticsEnabled.onChange(() => {
      hapticsNotifications++;
    });

    settingsActions.setThemeMode("dark");
    stop();

    expect(hapticsNotifications).toBe(0);
  });

  test("setting the same value again notifies nobody", () => {
    let themeNotifications = 0;
    const stop = settings$.themeMode.onChange(() => {
      themeNotifications++;
    });

    settingsActions.setThemeMode("dark");
    settingsActions.setThemeMode("dark");
    stop();

    expect(themeNotifications).toBe(1);
  });
});
