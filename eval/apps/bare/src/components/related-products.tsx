import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { memo, useRef } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Product } from '@/services/products-api';
import { useFavoritesStore } from '@/stores/favorites-store';
import { useTransitionStore } from '@/stores/transition-store';

const CARD_WIDTH = 136;
const THUMB_SIZE = 136;

function RelatedProductCardInner({ product }: { product: Product }) {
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
    <Pressable onPress={handlePress} style={styles.card}>
      <View ref={containerRef} collapsable={false} style={styles.thumbWrap}>
        <Image source={{ uri: product.thumbnail }} style={styles.thumb} contentFit="cover" />
        <Pressable onPress={() => toggle(product.id)} hitSlop={10} style={styles.heartButton}>
          <ThemedText style={[styles.heart, isFavorite && { color: theme.accent }]}>
            {isFavorite ? '♥' : '♡'}
          </ThemedText>
        </Pressable>
      </View>
      <ThemedText numberOfLines={2} type="small" style={styles.title}>
        {product.title}
      </ThemedText>
      <ThemedText type="smallBold">${product.price.toFixed(2)}</ThemedText>
    </Pressable>
  );
}

const RelatedProductCard = memo(RelatedProductCardInner);

export function RelatedProducts({ products }: { products: Product[] }) {
  if (products.length === 0) return null;

  return (
    <View style={styles.section}>
      <ThemedText type="smallBold" style={styles.heading}>
        You might also like
      </ThemedText>
      <FlatList
        data={products}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyExtractor={(item) => `related-${item.id}`}
        renderItem={({ item }) => <RelatedProductCard product={item} />}
        contentContainerStyle={styles.list}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginTop: Spacing.four,
  },
  heading: {
    marginBottom: Spacing.three,
  },
  list: {
    gap: Spacing.three,
  },
  card: {
    width: CARD_WIDTH,
    gap: Spacing.one,
  },
  thumbWrap: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: Spacing.two,
    overflow: 'hidden',
  },
  thumb: {
    width: '100%',
    height: '100%',
  },
  heartButton: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heart: {
    fontSize: 16,
    color: '#ffffff',
  },
  title: {
    marginTop: Spacing.one,
  },
});
