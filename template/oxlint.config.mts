import { reactNative } from "@ashstack/lint/react-native";
import { defineConfig } from "oxlint";

export default defineConfig({
  extends: [reactNative()],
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
        },
      },
    ],
  },
  overrides: [
    {
      // what: Unistyles rewrites RN Pressable to track callback styles; Gesture Handler's Pressable is not rewritten.
      files: ["src/components/ui/pressable.tsx"],
      rules: { "no-restricted-imports": "off" },
    },
    {
      files: ["src/api/lib/client.ts"],
      rules: { "typescript/no-unsafe-type-assertion": "off" },
    },
  ],
});
