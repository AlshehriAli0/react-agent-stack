import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInUp, LinearTransition } from 'react-native-reanimated';
import type { FlatList as RNFlatList } from 'react-native';

import { FavoritesSheet } from '@/components/favorites-sheet';
import { OfflineBanner } from '@/components/offline-banner';
import { ProductCardGrid } from '@/components/product-card-grid';
import { ProductCardList } from '@/components/product-card-list';
import { SearchBar } from '@/components/search-bar';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useScrollMemory } from '@/hooks/use-scroll-memory';
import { useTheme } from '@/hooks/use-theme';
import type { Product } from '@/services/products-api';
import { useFavoritesStore } from '@/stores/favorites-store';
import { useProductsStore } from '@/stores/products-store';

const GRID_COLUMNS = 3;
const GRID_GAP = 2;

type ViewMode = 'list' | 'grid';

export default function BrowseScreen() {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const [mode, setMode] = useState<ViewMode>('list');
  const [searchText, setSearchText] = useState('');
  const deferredSearch = useDeferredValue(searchText);

  const { status, error, products, revealCount, hasCache, init, retry, loadMore } =
    useProductsStore();
  const hydrateFavorites = useFavoritesStore((state) => state.hydrate);

  useEffect(() => {
    init();
    hydrateFavorites();
  }, [init, hydrateFavorites]);

  const query = deferredSearch.trim().toLowerCase();
  const visibleProducts = useMemo(() => {
    if (!query) return products.slice(0, revealCount);
    return products.filter((product) => product.title.toLowerCase().includes(query));
  }, [products, revealCount, query]);

  const listRef = useRef<RNFlatList<Product>>(null);
  const gridRef = useRef<RNFlatList<Product>>(null);
  const listScroll = useScrollMemory(deferredSearch);
  const gridScroll = useScrollMemory(deferredSearch);

  const gridSize = Math.floor((Math.min(width, MaxContentWidth) - GRID_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS);

  function handleEndReached() {
    if (!query) loadMore();
  }

  const showFullScreenError = status === 'error' && !hasCache;
  const showFullScreenLoading = status === 'loading' && !hasCache;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <OfflineBanner hasCache={hasCache} />

        <View style={styles.header}>
          <ThemedText type="subtitle" style={styles.heading}>
            Browse
          </ThemedText>
          <ModeToggle mode={mode} onChange={setMode} />
        </View>

        <View style={styles.searchWrap}>
          <SearchBar value={searchText} onChangeText={setSearchText} placeholder="Search products" />
        </View>

        {showFullScreenLoading && (
          <View style={styles.centerFill}>
            <ThemedText themeColor="textSecondary">Loading products…</ThemedText>
          </View>
        )}

        {showFullScreenError && (
          <View style={styles.centerFill}>
            <ThemedText style={styles.errorText}>Couldn&apos;t load products.</ThemedText>
            <ThemedText themeColor="textSecondary" style={styles.errorSubtext}>
              {error}
            </ThemedText>
            <Pressable onPress={retry} style={[styles.retryButton, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText type="smallBold">Retry</ThemedText>
            </Pressable>
          </View>
        )}

        {!showFullScreenLoading && !showFullScreenError && (
          <>
            {query.length > 0 && visibleProducts.length === 0 && (
              <View style={styles.centerFill}>
                <ThemedText themeColor="textSecondary">No products match &quot;{searchText}&quot;</ThemedText>
              </View>
            )}

            <Animated.FlatList
              ref={listRef}
              style={[styles.list, mode !== 'list' && styles.hidden]}
              data={visibleProducts}
              keyExtractor={(item) => `list-${item.id}`}
              renderItem={({ item }) => (
                <Animated.View entering={FadeInUp.duration(200)} layout={LinearTransition}>
                  <ProductCardList product={item} />
                </Animated.View>
              )}
              itemLayoutAnimation={LinearTransition}
              onScroll={listScroll.onScroll}
              onContentSizeChange={() => {
                const restore = listScroll.consumeRestore();
                if (restore != null) listRef.current?.scrollToOffset({ offset: restore, animated: false });
              }}
              onEndReachedThreshold={0.4}
              onEndReached={handleEndReached}
              contentContainerStyle={styles.listContent}
              scrollEventThrottle={16}
            />

            <Animated.FlatList
              ref={gridRef}
              style={[styles.list, mode !== 'grid' && styles.hidden]}
              data={visibleProducts}
              keyExtractor={(item) => `grid-${item.id}`}
              numColumns={GRID_COLUMNS}
              key={`grid-${GRID_COLUMNS}`}
              renderItem={({ item }) => (
                <Animated.View entering={FadeInUp.duration(200)} layout={LinearTransition}>
                  <ProductCardGrid product={item} size={gridSize} />
                </Animated.View>
              )}
              itemLayoutAnimation={LinearTransition}
              columnWrapperStyle={styles.gridRow}
              onScroll={gridScroll.onScroll}
              onContentSizeChange={() => {
                const restore = gridScroll.consumeRestore();
                if (restore != null) gridRef.current?.scrollToOffset({ offset: restore, animated: false });
              }}
              onEndReachedThreshold={0.4}
              onEndReached={handleEndReached}
              contentContainerStyle={styles.gridContent}
              scrollEventThrottle={16}
            />
          </>
        )}
      </SafeAreaView>

      <FavoritesSheet products={products} />
    </ThemedView>
  );
}

function ModeToggle({ mode, onChange }: { mode: ViewMode; onChange: (mode: ViewMode) => void }) {
  const theme = useTheme();
  return (
    <View style={[styles.toggle, { backgroundColor: theme.backgroundElement }]}>
      {(['list', 'grid'] as const).map((option) => (
        <Pressable
          key={option}
          onPress={() => onChange(option)}
          style={[styles.toggleOption, mode === option && { backgroundColor: theme.backgroundSelected }]}>
          <ThemedText type="smallBold">{option === 'list' ? '☰' : '▦'}</ThemedText>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
  },
  heading: {
    fontSize: 28,
  },
  toggle: {
    flexDirection: 'row',
    borderRadius: Spacing.two,
    padding: 2,
  },
  toggleOption: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
    borderRadius: Spacing.two - 2,
  },
  searchWrap: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  centerFill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
  },
  errorText: {
    fontSize: 16,
  },
  errorSubtext: {
    textAlign: 'center',
  },
  retryButton: {
    marginTop: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.two,
  },
  list: {
    flex: 1,
  },
  hidden: {
    display: 'none',
  },
  listContent: {
    paddingBottom: 140,
  },
  gridContent: {
    paddingBottom: 140,
    gap: GRID_GAP,
  },
  gridRow: {
    gap: GRID_GAP,
  },
});
