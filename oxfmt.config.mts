import fmt from "@ashstack/fmt";
import { defineConfig } from "oxfmt";

export default defineConfig({
  ...fmt,
  ignorePatterns: [
    ".playground/**",
    "**/node_modules/**",
    "template/**",
    "docs/**",
    "eval/apps/**",
    "eval/runs/**",
    "eval/*.md",
    "CONTEXT.md",
    "OPEN.md",
  ],
});
