import { Text as PlainText, type TextProps } from "react-native-plain-text";
import { StyleSheet, withUnistyles } from "react-native-unistyles";

type Variant = "display" | "title" | "body" | "label" | "caption";
type Tone = "default" | "muted" | "accent" | "danger" | "inverted";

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
  "onLayout",
  "lineBreakStrategyIOS",
  "textBreakStrategy",
  "android_hyphenationFrequency",
  "ref",
  "text",
  "hyphens",
  "lang",
  "unstable_lineHeightClippingCompat",
]);

const LOWERCASE_A = 97;

const canUsePlainText = (rest: Record<string, unknown>) => {
  for (const prop in rest) {
    if (PLAIN_TEXT_PROPS.has(prop)) continue;
    if (prop.charCodeAt(0) === LOWERCASE_A && (prop.startsWith("accessibility") || prop.startsWith("aria-"))) continue;
    return false;
  }
  return true;
};

const ThemedText = withUnistyles(({ style, children, deopt, ...rest }: TextProps) => {
  const flatStyle = StyleSheet.flatten(style);
  const unsupportedDecoration = flatStyle?.textDecorationColor != null || flatStyle?.textDecorationStyle != null;

  return (
    <PlainText deopt={deopt === true || unsupportedDecoration || !canUsePlainText(rest)} style={style} {...rest}>
      {children}
    </PlainText>
  );
});

export function Text({ variant = "body", tone = "default", style, ...rest }: Props) {
  return <ThemedText maxFontSizeMultiplier={1.35} style={[styles.text(variant, tone), style]} {...rest} />;
}

const styles = StyleSheet.create(theme => ({
  text: (variant: Variant, tone: Tone) => ({
    ...theme.text[variant],
    color: {
      default: theme.colors.text,
      muted: theme.colors.textMuted,
      accent: theme.colors.accent,
      danger: theme.colors.danger,
      inverted: theme.colors.textInverted,
    }[tone],
  }),
}));
