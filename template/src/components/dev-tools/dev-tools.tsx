import { Genie } from "genie-react/native";
import { Platform } from "react-native";
import { queryClient } from "@/lib/query-client";

// why: an Android emulator reaches the host machine only at 10.0.2.2, and a
// physical device at neither name, so it needs the LAN address supplied.
const host = process.env.EXPO_PUBLIC_GENIE_HOST ?? (Platform.OS === "android" ? "10.0.2.2" : "localhost");

export const DevTools = () => {
  if (!__DEV__) return null;

  return <Genie url={`ws://${host}:4390/__genie/ws`} appName="react-agent-stack" queryClient={queryClient} />;
};
