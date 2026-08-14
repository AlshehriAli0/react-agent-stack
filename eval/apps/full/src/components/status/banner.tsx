import type { ReactNode } from "react";
import Animated, { SlideInUp, SlideOutUp } from "react-native-reanimated";
import { StyleSheet } from "react-native-unistyles";
import { Text } from "@/components/ui/text";

type BannerTone = "danger" | "muted" | "success";

interface BannerProps {
  tone: BannerTone;
  children: ReactNode;
}

export function Banner({ tone, children }: BannerProps) {
  return (
    <Animated.View entering={SlideInUp.springify().dampingRatio(1)} exiting={SlideOutUp} style={styles.banner(tone)}>
      <Text variant="caption" tone={tone === "muted" ? "muted" : "default"} style={styles.text(tone)}>
        {children}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create(theme => ({
  banner: (tone: BannerTone) => ({
    paddingHorizontal: theme.space.lg,
    paddingVertical: theme.space.sm,
    backgroundColor: {
      danger: theme.colors.danger,
      success: theme.colors.success,
      muted: theme.colors.surfaceRaised,
    }[tone],
  }),
  text: (tone: BannerTone) => (tone === "muted" ? {} : { color: theme.colors.textInverted }),
}));
