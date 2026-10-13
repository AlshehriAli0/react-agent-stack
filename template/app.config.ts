import type { ConfigContext, ExpoConfig } from "expo/config";

interface Variant {
  suffix: string;
}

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

    runtimeVersion: { policy: "fingerprint" },

    updates: {
      ...config.updates,
      checkAutomatically: "ON_LOAD",
      fallbackToCacheTimeout: 0,
      enableBsdiffPatchSupport: true,
    },

    ios: {
      ...config.ios,
      deploymentTarget: "16.4",
      infoPlist: {
        ...config.ios?.infoPlist,
        ITSAppUsesNonExemptEncryption: false,
      },
    },

    plugins: [
      ...(config.plugins ?? []),
      [
        "expo-build-properties",
        {
          android: {
            enableMinifyInReleaseBuilds: true,
            enableShrinkResourcesInReleaseBuilds: true,
            usePrecompiledHeaders: true,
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
