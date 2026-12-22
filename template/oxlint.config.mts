import { reactNative } from "@ashstack/lint/react-native";
import { defineConfig } from "oxlint";

export default defineConfig({
  extends: [reactNative()],
  options: { typeAware: true, reportUnusedDisableDirectives: "error" },
  env: { node: true },
  ignorePatterns: ["**/node_modules/**", "**/dist/**", "**/*.d.ts"],
  rules: {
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
