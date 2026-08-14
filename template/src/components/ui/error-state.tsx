import type { StyleProp, ViewStyle } from "react-native";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { formatError } from "@/utils/format-error";

interface Props {
  title?: string;
  error?: unknown;
  onRetry?: () => void;
  retryLabel?: string;
  style?: StyleProp<ViewStyle>;
}

// why: a title the reader can act on comes first and the thrown message second,
// because `error.message` is written for whoever wrote the endpoint. Both are
// shown: the message is the only thing that tells a 401 apart from a timeout.
export function ErrorState({
  title = "Something went wrong.",
  error,
  onRetry,
  retryLabel = "Try again",
  style,
}: Props) {
  const detail = error === undefined ? undefined : formatError(error);

  return (
    <View style={[styles.root, style]}>
      <Text variant="title">{title}</Text>
      {detail === undefined ? null : <Text tone="muted">{detail}</Text>}
      {onRetry === undefined ? null : (
        <Pressable onPress={onRetry}>
          <Text variant="label">{retryLabel}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create(theme => ({
  root: {
    alignItems: "center",
    justifyContent: "center",
    gap: theme.space.md,
    padding: theme.space.xl,
  },
}));
