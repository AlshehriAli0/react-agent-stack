import { LegendList } from "@legendapp/list/react-native";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { Product } from "@/api/products";
import { useRelatedProducts } from "@/api/products";
import { Text } from "@/components/ui/text";
import { RELATED_CARD_WIDTH, RelatedProductCard } from "./related-product-card";

interface RelatedProductsProps {
  category: string;
  excludeId: number;
}

const keyOf = (item: Product) => String(item.id);

const renderItem = ({ item }: { item: Product }) => (
  <RelatedProductCard id={item.id} title={item.title} price={item.price} thumbnail={item.thumbnail} />
);

// why: silent when there is nothing to show — a failed or empty "you might
// also like" fetch is not worth interrupting the product the person came for.
export function RelatedProducts({ category, excludeId }: RelatedProductsProps) {
  const { data, isPending, isError } = useRelatedProducts({ category });
  const items = (data?.products ?? []).filter(product => product.id !== excludeId);

  if (isPending || isError || items.length === 0) return null;

  return (
    <View style={styles.container}>
      <Text variant="label" tone="muted">
        You might also like
      </Text>
      <LegendList
        data={items}
        renderItem={renderItem}
        keyExtractor={keyOf}
        recycleItems
        horizontal
        showsHorizontalScrollIndicator={false}
        estimatedItemSize={RELATED_CARD_WIDTH}
        contentContainerStyle={styles.listContent}
      />
    </View>
  );
}

const styles = StyleSheet.create(theme => ({
  container: {
    gap: theme.space.sm,
  },
  listContent: {
    gap: theme.space.md,
  },
}));
