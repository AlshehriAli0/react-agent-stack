import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { memo, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Product } from '@/services/products-api';
import { useFavoritesStore } from '@/stores/favorites-store';
import { useTransitionStore } from '@/stores/transition-store';

export const PRODUCT_LIST_ROW_HEIGHT = 88;

function ProductCardListInner({ product }: { product: Product }) {
  const router = useRouter();
  const theme = useTheme();
  const containerRef = useRef<View>(null);
  const setOrigin = useTransitionStore((state) => state.setOrigin);
  const isFavorite = useFavoritesStore((state) => state.order.includes(product.id));
  const toggle = useFavoritesStore((state) => state.toggle);

  function handlePress() {
    containerRef.current?.measureInWindow((x, y, width, height) => {
      setOrigin(product.id, { x, y, width, height });
      router.push(`/product/${product.id}`);
    });
  }

  return (
    <Pressable onPress={handlePress} style={styles.row}>
      <View ref={containerRef} collapsable={false}>
        <Image source={{ uri: product.thumbnail }} style={styles.thumbnail} contentFit="cover" />
      </View>
      <View style={styles.info}>
        <ThemedText numberOfLines={2} style={styles.title}>
          {product.title}
        </ThemedText>
        <ThemedText type="smallBold">${product.price.toFixed(2)}</ThemedText>
      </View>
      <Pressable
        onPress={() => toggle(product.id)}
        hitSlop={10}
        style={styles.heartButton}>
        <ThemedText style={[styles.heart, isFavorite && { color: theme.accent }]}>
          {isFavorite ? '♥' : '♡'}
        </ThemedText>
      </Pressable>
    </Pressable>
  );
}

export const ProductCardList = memo(ProductCardListInner);

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    height: PRODUCT_LIST_ROW_HEIGHT,
    paddingHorizontal: Spacing.three,
    gap: Spacing.three,
  },
  thumbnail: {
    width: 64,
    height: 64,
    borderRadius: Spacing.two,
  },
  info: {
    flex: 1,
    gap: Spacing.half,
  },
  title: {
    fontSize: 15,
  },
  heartButton: {
    padding: Spacing.two,
  },
  heart: {
    fontSize: 22,
  },
});
