import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { StyleSheet } from "react-native-unistyles";
import { ThemeSwitcher } from "@/components/settings";
import { ErrorState } from "@/components/ui/error-state";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { TextInput } from "@/components/ui/text-input";

const KEYBOARD_GAP = 48;

const VARIANTS = ["display", "title", "body", "label", "caption"] as const;
const TONES = ["default", "muted", "accent", "danger"] as const;
const BUTTONS = ["primary", "surface", "ghost"] as const;

const SAMPLE_ERROR = new Error("Request timed out after 10000ms");

interface SectionProps {
  title: string;
  children: ReactNode;
}

const Section = ({ title, children }: SectionProps) => (
  <View style={styles.section}>
    <Text variant="caption" tone="muted">
      {title.toUpperCase()}
    </Text>
    {children}
  </View>
);

export default function HomeScreen() {
  const [note, setNote] = useState("");
  const [retries, setRetries] = useState(0);

  return (
    // why: the background sits on this View and not on the scroll view's content,
    // because the Babel plugin only tracks components imported from react-native.
    // A theme colour handed to KeyboardAwareScrollView resolves once at mount and
    // then stays that colour through an appearance change, with nothing to warn you.
    <View style={styles.screen}>
      <KeyboardAwareScrollView bottomOffset={KEYBOARD_GAP} contentContainerStyle={styles.content}>
        <View style={styles.section}>
          <Text variant="display">React Agent Stack</Text>
          <Text variant="body" tone="muted">
            Read docs/index.md before your first edit. Delete this file and build your first screen in its place —
            everything below is the design system it will use.
          </Text>
        </View>

        <Section title="Type">
          {VARIANTS.map(variant => (
            <Text key={variant} variant={variant}>
              {variant}
            </Text>
          ))}
        </Section>

        <Section title="Tone">
          {TONES.map(tone => (
            <Text key={tone} variant="body" tone={tone}>
              {tone}
            </Text>
          ))}
        </Section>

        <Section title="Controls">
          <View style={styles.row}>
            {BUTTONS.map(variant => (
              <Pressable key={variant} variant={variant}>
                <Text variant="label">{variant}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            label="A field"
            value={note}
            onChangeText={setNote}
            placeholder="Type here — the keyboard is handled"
          />
        </Section>

        <Section title="Failure">
          <ErrorState
            title="Couldn't load your notes."
            error={SAMPLE_ERROR}
            onRetry={() => {
              setRetries(retries + 1);
            }}
          />
          <Text variant="caption" tone="muted">
            {`Retried ${retries} times. Every screen that can fail owes the reader this much: what happened, and a way out.`}
          </Text>
        </Section>

        <Section title="Appearance">
          <ThemeSwitcher />
        </Section>
      </KeyboardAwareScrollView>
    </View>
  );
}

const styles = StyleSheet.create((theme, rt) => ({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  content: {
    gap: theme.space.xxl,
    paddingHorizontal: theme.space.lg,
    paddingTop: rt.insets.top + theme.space.xl,
    paddingBottom: rt.insets.bottom + theme.space.xxl,
  },
  section: {
    gap: theme.space.sm,
  },
  row: {
    flexDirection: "row",
    gap: theme.space.sm,
  },
}));
