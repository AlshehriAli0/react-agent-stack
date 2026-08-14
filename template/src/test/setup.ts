import { mock } from "bun:test";

// why: MMKV needs a native runtime, so any module that persists state cannot be
// imported by a test until this boundary is replaced. Without it a test has two
// options and both are bad: skip the module, or rebuild it locally and test a
// copy that cannot fail. Registered as a preload in bunfig.toml so it runs before
// any test file imports anything.
await mock.module("@/lib/storage", () => ({ persist: () => undefined }));
