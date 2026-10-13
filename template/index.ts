// what: Unistyles and global fetch must initialize before expo-router imports screens.
import "./unistyles";
import "@/lib/nitro-fetch";
import "expo-router/entry";
