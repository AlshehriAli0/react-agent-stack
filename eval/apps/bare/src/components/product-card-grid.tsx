import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { memo, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useFavoritesStore } from '@/stores/favorites-store';
import { useTransitionStore } from '@/stores/transition-store';
import type { Product } from '@/services/products-api';

export function ProductCardGridInner({ product, size }: { product: Product; size: number }) {
  const router = useRouter();
  const containerRef = useRef<View>(null);
  const setOrigin = useTransitionStore((state) => state.setOrigin);
  const isFavorite = useFavoritesStore((state) => state.order.includes(product.id));

  function handlePress() {
    containerRef.current?.measureInWindow((x, y, width, height) => {
      setOrigin(product.id, { x, y, width, height });
      router.push(`/product/${product.id}`);
    });
  }

  return (
    <Pressable onPress={handlePress} style={{ width: size, height: size }}>
      <View ref={containerRef} collapsable={false} style={styles.fill}>
        <Image source={{ uri: product.thumbnail }} style={styles.fill} contentFit="cover" />
        {isFavorite && (
          <View style={styles.badge}>
            <ThemedText style={styles.badgeText}>♥</ThemedText>
          </View>
        )}
      </View>
    </Pressable>
  );
}

export const ProductCardGrid = memo(ProductCardGridInner);

const styles = StyleSheet.create({
  fill: {
    width: '100%',
    height: '100%',
  },
  badge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: '#E0364C',
    fontSize: 13,
  },
});
