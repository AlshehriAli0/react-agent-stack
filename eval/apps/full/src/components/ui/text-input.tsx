import type { Ref } from "react";
import type { TextInputProps } from "react-native";
import { TextInput as RNTextInput, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Text } from "@/components/ui/text";

// why: the Babel plugin themes the `style` prop but never the colour props, so
// placeholder and caret would keep the palette they mounted with.
const ThemedInput = withUnistyles(RNTextInput, theme => ({
  placeholderTextColor: theme.colors.textMuted,
  selectionColor: theme.colors.accent,
}));

export type TextInputRef = RNTextInput;

interface Props extends TextInputProps {
  label?: string;
  error?: string;
  ref?: Ref<TextInputRef>;
}

export function TextInput({ label, error, style, ref, ...rest }: Props) {
  return (
    <View style={styles.field}>
      {label === undefined ? null : (
        <Text variant="label" tone="muted">
          {label}
        </Text>
      )}
      <ThemedInput ref={ref} style={[styles.input(error !== undefined), style]} {...rest} />
      {error === undefined ? null : (
        <Text variant="caption" tone="danger">
          {error}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create(theme => ({
  field: {
    gap: theme.space.xs,
  },
  input: (invalid: boolean) => ({
    paddingHorizontal: theme.space.lg,
    paddingVertical: theme.space.md,
    borderRadius: theme.radius.md,
    borderCurve: theme.curve,
    borderWidth: 1,
    borderColor: invalid ? theme.colors.danger : theme.colors.border,
    backgroundColor: theme.colors.surface,
    color: theme.colors.text,
    fontSize: theme.text.body.fontSize,
  }),
}));
