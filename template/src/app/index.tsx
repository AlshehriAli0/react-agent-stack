import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { StyleSheet, withUnistyles } from "react-native-unistyles";

import { ThemeSwitcher } from "@/components/settings";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { TextInput } from "@/components/ui/text-input";

const KEYBOARD_GAP = 48;
const ThemedScrollView = withUnistyles(KeyboardAwareScrollView);

const VARIANTS = ["display", "title", "body", "label", "caption"] as const;
const TONES = ["default", "muted", "accent", "danger"] as const;
const BUTTONS = ["primary", "surface", "ghost"] as const;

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

const NoteInput = () => {
  const [note, setNote] = useState("");

  return (
    <TextInput label="A field" value={note} onChangeText={setNote} placeholder="Type here — the keyboard is handled" />
  );
};

export default function HomeScreen() {
  return (
    <View style={styles.screen}>
      <ThemedScrollView bottomOffset={KEYBOARD_GAP} contentContainerStyle={styles.content}>
        <View style={styles.section}>
          <Text variant="display">ashStack</Text>
          <Text variant="body" tone="muted">
            Read agent-docs/index.md before your first edit. Delete this file and build your first screen in its place —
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
          <NoteInput />
        </Section>

        <Section title="Appearance">
          <ThemeSwitcher />
        </Section>
      </ThemedScrollView>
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
