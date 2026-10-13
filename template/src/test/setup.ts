// what: MMKV imports need a native runtime; tests replace the storage boundary before importing stores.
import { mock } from "bun:test";

await mock.module("@/lib/storage", () => ({ persist: () => undefined }));
