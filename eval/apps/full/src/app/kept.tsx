import { useValue } from "@legendapp/state/react";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { KeptReorderableList } from "@/components/kept";
import { SearchBar } from "@/components/search";
import { Banner } from "@/components/status";
import { Text } from "@/components/ui/text";
import { isOnline$ } from "@/stores/connectivity-store";
import { kept$, keptActions, keptSyncStatus$ } from "@/stores/kept-store";
import { formatPrice } from "@/utils/format-price";

export default function KeptScreen() {
  const [query, setQuery] = useState("");

  const items = useValue(() => kept$.items.get());
  const total = useValue(() => kept$.items.get().reduce((sum, item) => sum + item.price, 0));
  const syncStatus = useValue(keptSyncStatus$);
  const isOnline = useValue(isOnline$);

  const trimmedQuery = query.trim().toLowerCase();
  const visibleItems =
    trimmedQuery.length === 0 ? items : items.filter(item => item.title.toLowerCase().includes(trimmedQuery));

  const renderStatusBanner = () => {
    if (!isOnline) {
      return (
        <Banner tone="danger">You're offline — your kept list is saved on this device and will sync later.</Banner>
      );
    }
    if (syncStatus === "error") {
      return <Banner tone="danger">Couldn't save your kept list online. It's still safe on this device.</Banner>;
    }
    if (syncStatus === "syncing") {
      return <Banner tone="muted">Saving…</Banner>;
    }
    return null;
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text variant="title">Kept</Text>
        <Text variant="body" tone="muted">
          {items.length} {items.length === 1 ? "item" : "items"} · {formatPrice(total)}
        </Text>
      </View>

      {renderStatusBanner()}

      {items.length === 0 ? (
        <View style={styles.empty}>
          <Text tone="muted">Nothing kept yet. Tap the heart on a product to keep it here.</Text>
        </View>
      ) : (
        <>
          <View style={styles.searchField}>
            <SearchBar
              onChangeText={setQuery}
              onClear={() => {
                setQuery("");
              }}
              placeholder="Search kept items"
            />
          </View>
          {visibleItems.length === 0 ? (
            <View style={styles.empty}>
              <Text tone="muted">No kept items match “{query.trim()}”.</Text>
            </View>
          ) : (
            <KeptReorderableList
              items={visibleItems}
              onReorder={keptActions.reorderVisible}
              onRemove={keptActions.remove}
            />
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create((theme, rt) => ({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  content: {
    gap: theme.space.md,
    paddingHorizontal: theme.space.lg,
    paddingTop: theme.space.lg,
    paddingBottom: rt.insets.bottom + theme.space.xxl,
  },
  header: {
    gap: theme.space.xs,
  },
  searchField: {
    paddingBottom: theme.space.xs,
  },
  empty: {
    paddingVertical: theme.space.xxl,
    alignItems: "center",
  },
}));
