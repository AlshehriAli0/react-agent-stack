import { LegendList, type LegendListRef } from "@legendapp/list/react-native";
import { useValue } from "@legendapp/state/react";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import { ActivityIndicator, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { Product } from "@/api/products";
import { useInfiniteProducts } from "@/api/products";
import {
  GRID_COLUMNS,
  ProductGridTile,
  ProductListRow,
  ProductViewToggle,
  type ProductViewMode,
} from "@/components/product";
import { SearchBar } from "@/components/search";
import { Banner } from "@/components/status";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { isOnline$ } from "@/stores/connectivity-store";
import { kept$ } from "@/stores/kept-store";
import { formatError } from "@/utils/format-error";

const SEARCH_DEBOUNCE_MS = 350;
const keyOf = (item: Product) => String(item.id);

export default function BrowseScreen() {
  const router = useRouter();
  const [viewMode, setViewMode] = useState<ProductViewMode>("list");
  const [committedQuery, setCommittedQuery] = useState("");

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listRef = useRef<LegendListRef>(null);
  const browseOffsetRef = useRef(0);
  const previousQueryRef = useRef(committedQuery);

  const isOnline = useValue(isOnline$);
  const keptCount = useValue(() => kept$.items.get().length);

  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isPending, isError, error } = useInfiniteProducts({
    query: committedQuery,
  });

  const products = data?.pages.flatMap(page => page.products) ?? [];

  const handleSearchChange = (text: string) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setCommittedQuery(text.trim());
    }, SEARCH_DEBOUNCE_MS);
  };

  const handleSearchClear = () => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setCommittedQuery("");
  };

  useEffect(() => {
    const previous = previousQueryRef.current;
    previousQueryRef.current = committedQuery;

    const startedSearching = previous === "" && committedQuery !== "";
    const stoppedSearching = previous !== "" && committedQuery === "";

    if (startedSearching) {
      void listRef.current?.scrollToOffset({ offset: 0, animated: false });
    } else if (stoppedSearching) {
      requestAnimationFrame(() => {
        void listRef.current?.scrollToOffset({ offset: browseOffsetRef.current, animated: false });
      });
    }
  }, [committedQuery]);

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (committedQuery === "") browseOffsetRef.current = event.nativeEvent.contentOffset.y;
  };

  // why: a list row — @legendapp/list needs a stable renderItem to keep its recycling pool and measurement cache.
  const renderItem = useCallback(
    ({ item }: { item: Product }) =>
      viewMode === "grid" ? (
        <ProductGridTile id={item.id} title={item.title} price={item.price} thumbnail={item.thumbnail} />
      ) : (
        <ProductListRow id={item.id} title={item.title} price={item.price} thumbnail={item.thumbnail} />
      ),
    [viewMode],
  );

  const handleEndReached = () => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  };

  const renderBody = () => {
    if (isPending) {
      return (
        <View style={styles.centered}>
          <ActivityIndicator />
        </View>
      );
    }

    if (isError) {
      return (
        <View style={styles.centered}>
          <Text tone="danger">{formatError(error)}</Text>
        </View>
      );
    }

    return (
      <LegendList
        ref={listRef}
        data={products}
        renderItem={renderItem}
        keyExtractor={keyOf}
        recycleItems
        numColumns={viewMode === "grid" ? GRID_COLUMNS : 1}
        dataKey={viewMode}
        estimatedItemSize={viewMode === "grid" ? 130 : 88}
        style={styles.list}
        contentContainerStyle={styles.listContent}
        onScroll={handleScroll}
        scrollEventThrottle={32}
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          <View style={styles.centered}>
            <Text tone="muted">{committedQuery ? "No products match your search." : "No products yet."}</Text>
          </View>
        }
        ListFooterComponent={isFetchingNextPage ? <ActivityIndicator style={styles.footerSpinner} /> : null}
      />
    );
  };

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Text variant="title">Products</Text>
          <Pressable
            variant="surface"
            onPress={() => {
              router.push("/kept");
            }}
            style={styles.keptButton}
          >
            <Text variant="label">{keptCount > 0 ? `Kept (${keptCount})` : "Kept"}</Text>
          </Pressable>
        </View>
        <View style={styles.headerRow}>
          <View style={styles.searchField}>
            <SearchBar onChangeText={handleSearchChange} onClear={handleSearchClear} />
          </View>
          <ProductViewToggle mode={viewMode} onChange={setViewMode} />
        </View>
      </View>

      {isOnline ? null : <Banner tone="danger">You're offline — showing what's already loaded.</Banner>}

      {renderBody()}
    </View>
  );
}

const styles = StyleSheet.create((theme, rt) => ({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  header: {
    gap: theme.space.sm,
    paddingHorizontal: theme.space.lg,
    paddingTop: rt.insets.top + theme.space.md,
    paddingBottom: theme.space.sm,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.space.sm,
  },
  searchField: {
    flex: 1,
  },
  keptButton: {
    paddingVertical: theme.space.xs,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: theme.space.xs,
    paddingBottom: rt.insets.bottom + theme.space.xxl,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: theme.space.xl,
  },
  footerSpinner: {
    paddingVertical: theme.space.lg,
  },
}));
