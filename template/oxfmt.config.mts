import fmt from "@ashstack/fmt";
import { defineConfig } from "oxfmt";

export default defineConfig({
  ...fmt,
  ignorePatterns: [
    ".agents/skills/**",
    ".claude/skills/**",
    "patches/**",
    "assets/**",
    ".expo/**",
    "ios/**",
    "android/**",
  ],
});
