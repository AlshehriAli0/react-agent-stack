import { reactNative } from "@ashstack/lint/react-native";
import { defineConfig } from "oxlint";

const MISSING_IN_HERMES = ["DisplayNames", "ListFormat", "Locale", "PluralRules", "RelativeTimeFormat", "Segmenter"];

const STORAGE = "Persist through `persist()` in src/lib/storage.ts, the one file that touches native storage.";

const restrictedImports = {
  paths: [
    { name: "react-native-mmkv", message: STORAGE },
    { name: "@legendapp/state/persist-plugins/mmkv", message: STORAGE },
    {
      name: "react-native-keyboard-controller",
      importNames: ["KeyboardProvider"],
      message: "`KeyboardProvider` is already mounted in src/app/_layout.tsx; a second one is a bug.",
    },
    {
      name: "@/api/lib/client",
      importNames: ["api", "publicApi"],
      message: "Call the endpoint from `src/api/<feature>/<feature>.requests.ts` and import that function here.",
    },
  ],
  allow: [
    { files: ["src/lib/storage.ts"], from: "react-native-mmkv" },
    { files: ["src/lib/storage.ts"], from: "@legendapp/state/persist-plugins/mmkv" },
    { files: ["src/app/_layout.tsx"], from: "react-native-keyboard-controller", importNames: ["KeyboardProvider"] },
    { files: ["src/api/**/*.requests.ts", "src/api/lib/test/**"], from: "@/api/lib/client" },
  ],
};

export default defineConfig({
  extends: [reactNative({ restrictedImports })],
  options: { typeAware: true, reportUnusedDisableDirectives: "error" },
  env: { node: true },
  ignorePatterns: ["**/node_modules/**", "**/dist/**", "**/*.d.ts"],
  rules: {
    "typescript/no-deprecated": "error",
    "typescript/no-floating-promises": "error",
    "typescript/only-throw-error": "error",
    "eslint/preserve-caught-error": "error",
    "@ashstack/react/components-tsx-only": ["error", { dir: "src/components" }],
    "@ashstack/react/prefer-design-system": [
      "error",
      {
        dir: "src/components/ui",
        alias: "@/components/ui",
        use: {
          Pressable: {
            replaces: "Pressable",
            from: "react-native-gesture-handler",
            path: "@/components/ui/pressable",
          },
          Touchable: {
            replaces: "Touchable",
            from: "react-native-gesture-handler",
            path: "@/components/ui/pressable",
          },
        },
      },
    ],
  },
  overrides: [
    {
      files: ["src/**/*.{ts,tsx}"],
      rules: {
        "typescript/no-unsafe-argument": "error",
        "typescript/no-unsafe-call": "error",
        "typescript/no-unsafe-member-access": "error",
        "typescript/no-unsafe-return": "error",
        "no-restricted-properties": [
          "error",
          ...MISSING_IN_HERMES.map(property => ({
            object: "Intl",
            property,
            message:
              "Hermes does not implement it, so it crashes on device. Install a polyfill (agent-docs/performance/startup-and-size.md#polyfills), then delete this name from MISSING_IN_HERMES in oxlint.config.mts.",
          })),
        ],
        "no-restricted-globals": [
          "error",
          {
            name: "fetch",
            message:
              "Call the API client in src/api/lib/client.ts: a direct fetch skips response validation and never reaches the query cache.",
          },
        ],
      },
    },
    {
      files: ["src/api/lib/**"],
      rules: { "no-restricted-globals": "off" },
    },
    {
      files: ["src/api/lib/client.ts"],
      rules: { "typescript/no-unsafe-type-assertion": "off" },
    },
  ],
});
