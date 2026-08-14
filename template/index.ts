// The entry point, and the reason `main` is this file rather than
// `expo-router/entry`.
//
// Everything here has to run before the router imports a single screen, and the
// order below is the order it runs in. Anything added later goes above the router
// import, never below it.
//
// `unistyles`: `StyleSheet.configure` has to run before the first
// `StyleSheet.create`. Every screen calls `create` at module scope and the router
// imports every screen, so configuring inside the root layout is already too late.
//
// `nitro-fetch`: replaces the global fetch process-wide. A side-effect module
// rather than an assignment here, because an assignment in this file would run
// after every import in it has already resolved, and something may have fetched
// by then.
import "./unistyles";
import "@/lib/nitro-fetch";

import "expo-router/entry";
