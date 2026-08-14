import BottomSheet, { BottomSheetScrollView } from '@gorhom/bottom-sheet';
import { Image } from 'expo-image';
import { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { SearchBar } from '@/components/search-bar';
import { SortableList } from '@/components/sortable-list';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useIsOnline } from '@/hooks/use-online';
import { useTheme } from '@/hooks/use-theme';
import type { Product } from '@/services/products-api';
import { useFavoritesStore } from '@/stores/favorites-store';
import { applyFilteredReorder } from '@/utils/reorder';

const COLLAPSED_HEIGHT = 84;
const ROW_HEIGHT = 72;

export function FavoritesSheet({ products }: { products: Product[] }) {
  const theme = useTheme();
  const isOnline = useIsOnline();
  const sheetRef = useRef<BottomSheet>(null);
  const [search, setSearch] = useState('');

  const order = useFavoritesStore((state) => state.order);
  const setOrder = useFavoritesStore((state) => state.setOrder);
  const toggle = useFavoritesStore((state) => state.toggle);
  const syncStatus = useFavoritesStore((state) => state.syncStatus);
  const reconcileNote = useFavoritesStore((state) => state.reconcileNote);

  const productsById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const favoriteProducts = useMemo(
    () => order.map((id) => productsById.get(id)).filter((p): p is Product => Boolean(p)),
    [order, productsById],
  );
  const total = useMemo(() => favoriteProducts.reduce((sum, p) => sum + p.price, 0), [favoriteProducts]);

  const query = search.trim().toLowerCase();
  const filteredFavorites = useMemo(() => {
    if (!query) return favoriteProducts;
    return favoriteProducts.filter((p) => p.title.toLowerCase().includes(query));
  }, [favoriteProducts, query]);

  function handleReorderEnd(newFiltered: Product[]) {
    const newFullOrder = applyFilteredReorder(order, newFiltered.map((p) => p.id));
    setOrder(newFullOrder);
  }

  const syncMessage = !isOnline
    ? "Offline — kept on this device, will sync when you're back online"
    : syncStatus === 'error'
      ? "Couldn't save online — kept safe on this device"
      : syncStatus === 'syncing'
        ? 'Saving…'
        : null;

  return (
    <BottomSheet
      ref={sheetRef}
      index={0}
      snapPoints={[COLLAPSED_HEIGHT, '85%']}
      enableDynamicSizing={false}
      handleComponent={null}
      backgroundStyle={{ backgroundColor: theme.background }}
      style={styles.sheet}>
      <BottomSheetScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={() => sheetRef.current?.snapToIndex(1)} style={styles.summary}>
          <View style={[styles.handleBar, { backgroundColor: theme.sheetHandle }]} />
          <View style={styles.summaryRow}>
            <ThemedText type="smallBold">
              {order.length === 0 ? 'No favorites yet' : `${order.length} kept`}
            </ThemedText>
            <ThemedText type="smallBold">${total.toFixed(2)}</ThemedText>
          </View>
          {reconcileNote ? (
            <ThemedText type="small" themeColor="success">
              {reconcileNote}
            </ThemedText>
          ) : (
            syncMessage && (
              <ThemedText type="small" themeColor={syncStatus === 'error' && isOnline ? 'danger' : 'textSecondary'}>
                {syncMessage}
              </ThemedText>
            )
          )}
        </Pressable>

        {order.length > 0 && (
          <View style={styles.searchWrap}>
            <SearchBar value={search} onChangeText={setSearch} placeholder="Narrow your favorites" />
          </View>
        )}

        {order.length === 0 ? (
          <View style={styles.empty}>
            <ThemedText themeColor="textSecondary">
              Tap the heart on anything you like to keep it here.
            </ThemedText>
          </View>
        ) : filteredFavorites.length === 0 ? (
          <View style={styles.empty}>
            <ThemedText themeColor="textSecondary">No favorites match &quot;{search}&quot;</ThemedText>
          </View>
        ) : (
          <SortableList
            data={filteredFavorites}
            keyExtractor={(item) => String(item.id)}
            itemHeight={ROW_HEIGHT}
            onReorderEnd={handleReorderEnd}
            renderItem={(item, dragHandle) => (
              <View style={[styles.row, { height: ROW_HEIGHT }]}>
                <Image source={{ uri: item.thumbnail }} style={styles.thumbnail} contentFit="cover" />
                <View style={styles.rowInfo}>
                  <ThemedText numberOfLines={1} style={styles.rowTitle}>
                    {item.title}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    ${item.price.toFixed(2)}
                  </ThemedText>
                </View>
                <Pressable onPress={() => toggle(item.id)} hitSlop={10} style={styles.removeButton}>
                  <ThemedText style={{ color: theme.accent }}>♥</ThemedText>
                </Pressable>
                {dragHandle}
              </View>
            )}
          />
        )}
      </BottomSheetScrollView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheet: {
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -2 },
  },
  content: {
    paddingBottom: Spacing.six,
  },
  summary: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    gap: Spacing.one,
  },
  handleBar: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: Spacing.two,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  searchWrap: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.one,
  },
  empty: {
    padding: Spacing.four,
    alignItems: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
    gap: Spacing.two,
  },
  thumbnail: {
    width: 52,
    height: 52,
    borderRadius: Spacing.two,
  },
  rowInfo: {
    flex: 1,
    gap: Spacing.half,
  },
  rowTitle: {
    fontSize: 14,
  },
  removeButton: {
    padding: Spacing.one,
  },
});
