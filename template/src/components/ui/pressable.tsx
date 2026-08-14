import type { PressableProps, StyleProp, ViewStyle } from "react-native";
import { Pressable as RNPressable } from "react-native";
import { StyleSheet } from "react-native-unistyles";

type Variant = "primary" | "surface" | "ghost";

interface Props extends Omit<PressableProps, "style"> {
  variant?: Variant;
  style?: StyleProp<ViewStyle>;
}

export function Pressable({ variant = "primary", style, ...rest }: Props) {
  return <RNPressable style={({ pressed }) => [styles.base(variant, pressed), style]} {...rest} />;
}

const styles = StyleSheet.create(theme => ({
  base: (variant: Variant, pressed: boolean) => ({
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: theme.space.sm,
    paddingHorizontal: theme.space.lg,
    borderRadius: theme.radius.md,
    borderCurve: theme.curve,
    opacity: pressed ? 0.7 : 1,
    backgroundColor: {
      primary: theme.colors.accent,
      surface: theme.colors.surface,
      ghost: "transparent",
    }[variant],
  }),
}));
