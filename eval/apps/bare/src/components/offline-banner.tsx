import Animated, { SlideInDown, SlideOutUp } from 'react-native-reanimated';
import { StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useIsOnline } from '@/hooks/use-online';
import { useTheme } from '@/hooks/use-theme';

export function OfflineBanner({ hasCache }: { hasCache: boolean }) {
  const isOnline = useIsOnline();
  const theme = useTheme();

  if (isOnline) return null;

  return (
    <Animated.View
      entering={SlideInDown.duration(220)}
      exiting={SlideOutUp.duration(180)}
      style={[styles.banner, { backgroundColor: theme.danger }]}>
      <ThemedText type="smallBold" style={styles.text}>
        {hasCache ? "You're offline — showing saved products" : "You're offline — connect to load products"}
      </ThemedText>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  banner: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    alignItems: 'center',
  },
  text: {
    color: '#ffffff',
  },
});
