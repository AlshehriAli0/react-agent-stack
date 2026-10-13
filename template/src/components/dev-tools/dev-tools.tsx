// what: Android emulators reach the host at 10.0.2.2; physical devices need EXPO_PUBLIC_GENIE_HOST.
import { Genie } from "genie-react/native";
import { Platform } from "react-native";

import { queryClient } from "@/lib/query-client";

const host = process.env.EXPO_PUBLIC_GENIE_HOST ?? (Platform.OS === "android" ? "10.0.2.2" : "localhost");

export const DevTools = () => {
  if (!__DEV__) return null;

  return <Genie url={`ws://${host}:4390/__genie/ws`} appName="ashstack" queryClient={queryClient} />;
};
