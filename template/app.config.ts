import type { ConfigContext, ExpoConfig } from "expo/config";

// This layers on top of app.json rather than replacing it. `expo install`
// registers config plugins by writing to app.json and refuses to edit a dynamic
// config, so deleting app.json would silently stop new native packages from
// registering themselves.
//
// Static values belong in app.json. Anything that depends on the build goes here.

interface Variant {
  suffix: string;
}

// Set per profile in eas.json, so a preview build installs alongside production
// instead of replacing it.
const VARIANTS: Record<string, Variant> = {
  development: { suffix: " (Dev)" },
  preview: { suffix: " (Preview)" },
  production: { suffix: "" },
};

export default ({ config }: ConfigContext): ExpoConfig => {
  const variant = VARIANTS[process.env.APP_VARIANT ?? "production"] ?? { suffix: "" };

  return {
    ...config,
    name: `${config.name ?? "App"}${variant.suffix}`,
    slug: config.slug ?? "app",

    // `version` is not set here on purpose: it arrives with `...config` from
    // app.json, which is the one place to bump it. `eas.json` sets appVersionSource
    // to remote, so build numbers come from EAS and that stays the marketing
    // version.

    // A hash of everything affecting the native build, which is what makes an
    // update reach exactly the builds that can run it. The cost is that anything
    // hashed and irrelevant forces a rebuild for nothing: .fingerprintignore is
    // the other half of this setting and is not optional.
    runtimeVersion: { policy: "fingerprint" },

    updates: {
      ...config.updates,
      // `eas update:configure` writes the url. Until it has been run there is no
      // update server and these settings do nothing.
      checkAutomatically: "ON_LOAD",
      // Never block the launch waiting for an update. The app starts on the
      // bundle it has and picks the new one up next launch.
      fallbackToCacheTimeout: 0,
      // Ships binary diffs instead of whole bundles. Off by default; there is no
      // reason to send the whole thing when the difference is a few kilobytes.
      enableBsdiffPatchSupport: true,
    },

    ios: {
      ...config.ios,
      // The built-in field. `expo-build-properties` also accepts a
      // `deploymentTarget`, and it is deprecated from SDK 56 onward.
      deploymentTarget: "16.4",
      infoPlist: {
        ...config.ios?.infoPlist,
        // Answers Apple's export-compliance question once, here, instead of on
        // every single submission. Set it to true only if you add non-exempt
        // encryption of your own; standard HTTPS is exempt.
        ITSAppUsesNonExemptEncryption: false,
      },
    },

    plugins: [
      // Appended, not replaced. `expo install` writes plugin entries into
      // app.json, so dropping what is already there would unregister every
      // native package that registered itself.
      ...(config.plugins ?? []),
      [
        "expo-build-properties",
        {
          android: {
            // R8. Off by default in Expo, and it is the difference between a
            // release APK that ships your whole dependency tree and one that
            // ships the parts you call. Turning it on late is how you find out a
            // reflective library needed a keep rule, so it is on from the start.
            enableMinifyInReleaseBuilds: true,
            // Drops unreferenced resources. Needs the line above to do anything.
            enableShrinkResourcesInReleaseBuilds: true,
            // Caches native headers between builds. Costs disk, saves minutes.
            usePrecompiledHeaders: true,
            // Android 8. Above Expo's default, which is what lets the modern
            // platform APIs be used without a runtime version check at each call.
            minSdkVersion: 26,
            compileSdkVersion: 36,
            targetSdkVersion: 36,
            buildToolsVersion: "36.0.0",
          },
        },
      ],
    ],
  };
};
