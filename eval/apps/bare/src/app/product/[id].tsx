/* eslint-disable react-hooks/immutability -- Reanimated shared values (`.value =`) are
   intentionally mutable UI-thread containers; the react-compiler lint rule doesn't
   recognize that pattern as safe, but mutating them is the correct/only Reanimated API. */
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  FadeInUp,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { RelatedProducts } from '@/components/related-products';
import { ThemedText } from '@/components/themed-text';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useFavoritesStore } from '@/stores/favorites-store';
import { useProductsStore } from '@/stores/products-store';
import { useTransitionStore } from '@/stores/transition-store';

const RELATED_LIMIT = 12;

const ANIMATION_MS = 300;

export default function ProductDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const productId = Number(id);
  const products = useProductsStore((state) => state.products);
  const product = useMemo(() => products.find((p) => p.id === productId), [products, productId]);
  const origin = useTransitionStore((state) => state.origin);
  const isFavorite = useFavoritesStore((state) => state.order.includes(productId));
  const toggle = useFavoritesStore((state) => state.toggle);

  const related = useMemo(() => {
    if (!product) return [];
    return products
      .filter((p) => p.category === product.category && p.id !== product.id)
      .slice(0, RELATED_LIMIT);
  }, [products, product]);

  const contentWidth = Math.min(width, MaxContentWidth);
  const heroHeight = contentWidth * 0.95;
  const originRect = useMemo(
    () =>
      origin && origin.productId === productId
        ? origin
        : { x: 0, y: heroHeight + insets.top, width: contentWidth, height: 0 },
    [origin, productId, contentWidth, heroHeight, insets.top],
  );

  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(1, { duration: ANIMATION_MS });
  }, [progress]);

  function handleClose() {
    progress.value = withTiming(0, { duration: ANIMATION_MS });
    setTimeout(() => router.back(), ANIMATION_MS);
  }

  const heroStyle = useAnimatedStyle(() => ({
    position: 'absolute',
    left: interpolate(progress.value, [0, 1], [originRect.x, 0]),
    top: interpolate(progress.value, [0, 1], [originRect.y, insets.top]),
    width: interpolate(progress.value, [0, 1], [originRect.width, contentWidth]),
    height: interpolate(progress.value, [0, 1], [originRect.height, heroHeight]),
    borderRadius: interpolate(progress.value, [0, 1], [Spacing.two, 0]),
    overflow: 'hidden',
  }));

  const overlayStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 1], [0, 1]),
  }));

  if (!product) {
    return (
      <View style={[styles.fill, { backgroundColor: theme.background }]}>
        <Pressable onPress={() => router.back()} style={styles.closeFallback}>
          <ThemedText>Close</ThemedText>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.fill}>
      <Animated.View style={[styles.overlay, { backgroundColor: theme.overlay }, overlayStyle]} />

      <Animated.View style={heroStyle}>
        <Image source={{ uri: product.thumbnail }} style={styles.fill} contentFit="cover" />
      </Animated.View>

      <Animated.View
        entering={FadeInUp.duration(260).delay(120)}
        style={[
          styles.sheet,
          { top: heroHeight + insets.top, backgroundColor: theme.background },
        ]}>
        <ScrollView
          style={styles.scrollFill}
          contentContainerStyle={styles.sheetContent}
          showsVerticalScrollIndicator={false}>
          <View style={styles.titleRow}>
            <ThemedText type="subtitle" style={styles.title}>
              {product.title}
            </ThemedText>
            <Pressable onPress={() => toggle(productId)} hitSlop={10}>
              <ThemedText style={[styles.heart, isFavorite && { color: theme.accent }]}>
                {isFavorite ? '♥' : '♡'}
              </ThemedText>
            </Pressable>
          </View>
          <ThemedText type="smallBold" style={styles.price}>
            ${product.price.toFixed(2)}
          </ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.description}>
            {product.description}
          </ThemedText>

          <RelatedProducts products={related} />
        </ScrollView>
      </Animated.View>

      <Pressable onPress={handleClose} style={[styles.closeButton, { top: insets.top + Spacing.two }]}>
        <View style={[styles.closeCircle, { backgroundColor: theme.overlay }]}>
          <ThemedText style={styles.closeGlyph}>✕</ThemedText>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: Spacing.four,
    borderTopRightRadius: Spacing.four,
  },
  scrollFill: {
    flex: 1,
  },
  sheetContent: {
    padding: Spacing.four,
    gap: Spacing.two,
    paddingBottom: Spacing.six,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  title: {
    flex: 1,
    fontSize: 22,
  },
  heart: {
    fontSize: 28,
  },
  price: {
    fontSize: 18,
  },
  description: {
    marginTop: Spacing.two,
    lineHeight: 22,
  },
  closeButton: {
    position: 'absolute',
    right: Spacing.three,
  },
  closeCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeGlyph: {
    color: '#ffffff',
    fontSize: 16,
  },
  closeFallback: {
    padding: Spacing.four,
  },
});
