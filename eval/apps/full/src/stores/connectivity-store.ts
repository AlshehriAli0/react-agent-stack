import { observable } from "@legendapp/state";

// why: not persisted — whether the device was online last time the app quit
// is not a fact worth restoring, and the hook that wires this up re-reads the
// real connection within the first tick of every launch anyway.
export const isOnline$ = observable(true);
