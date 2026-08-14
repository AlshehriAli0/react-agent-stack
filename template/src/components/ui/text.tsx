import type { TextProps } from "react-native";
import { Text as RNText } from "react-native";
import { PlainText } from "react-native-plain-text";
import { StyleSheet, withUnistyles } from "react-native-unistyles";

// why: the Babel plugin only swaps components imported from react-native for
// Unistyles-tracked ones, and PlainText is not one, so its colour would be
// resolved once and keep the old theme's value after an appearance change.
const ThemedPlainText = withUnistyles(PlainText);

type Variant = "display" | "title" | "body" | "label" | "caption";
type Tone = "default" | "muted" | "accent" | "danger";

interface Props extends TextProps {
  variant?: Variant;
  tone?: Tone;
}

const PLAIN_TEXT_PROPS = new Set([
  "numberOfLines",
  "ellipsizeMode",
  "allowFontScaling",
  "maxFontSizeMultiplier",
  "testID",
  "nativeID",
  "id",
  "role",
]);

const LOWERCASE_A = 97;

// why: an allowlist, so an unknown prop falls back instead of being silently dropped.
const canUsePlainText = (rest: Record<string, unknown>) => {
  for (const prop in rest) {
    if (PLAIN_TEXT_PROPS.has(prop)) continue;
    if (prop.charCodeAt(0) === LOWERCASE_A && (prop.startsWith("accessibility") || prop.startsWith("aria-"))) continue;
    return false;
  }
  return true;
};

export function Text({ variant = "body", tone = "default", style, children, ...rest }: Props) {
  const base = styles.text(variant, tone);
  const resolved = style === undefined ? base : [base, style];

  if (typeof children === "string" && canUsePlainText(rest)) {
    return (
      <ThemedPlainText maxFontSizeMultiplier={1.35} style={resolved} {...rest}>
        {children}
      </ThemedPlainText>
    );
  }

  return (
    <RNText maxFontSizeMultiplier={1.35} style={resolved} {...rest}>
      {children}
    </RNText>
  );
}

const styles = StyleSheet.create(theme => ({
  text: (variant: Variant, tone: Tone) => ({
    ...theme.text[variant],
    color: {
      default: theme.colors.text,
      muted: theme.colors.textMuted,
      accent: theme.colors.accent,
      danger: theme.colors.danger,
    }[tone],
  }),
}));
