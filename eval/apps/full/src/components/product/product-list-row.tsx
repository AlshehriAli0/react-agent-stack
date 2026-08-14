import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Text } from "@/components/ui/text";
import { formatPrice } from "@/utils/format-price";
import { KeptHeartButton } from "./kept-heart-button";
import { ProductCard } from "./product-card";

const IMAGE_SIZE = 64;

interface ProductListRowProps {
  id: number;
  title: string;
  price: number;
  thumbnail: string;
}

export function ProductListRow({ id, title, price, thumbnail }: ProductListRowProps) {
  return (
    <ProductCard id={id} thumbnail={thumbnail} resize={IMAGE_SIZE} style={styles.row} imageStyle={styles.image}>
      <View style={styles.info}>
        <Text variant="body" numberOfLines={2}>
          {title}
        </Text>
        <Text variant="label" tone="muted">
          {formatPrice(price)}
        </Text>
      </View>
      <KeptHeartButton item={{ id: String(id), title, price, thumbnail }} size={20} />
    </ProductCard>
  );
}

const styles = StyleSheet.create(theme => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.space.md,
    paddingHorizontal: theme.space.lg,
    paddingVertical: theme.space.sm,
  },
  image: {
    width: IMAGE_SIZE,
    height: IMAGE_SIZE,
    borderRadius: theme.radius.md,
    borderCurve: theme.curve,
    overflow: "hidden",
    backgroundColor: theme.colors.surface,
  },
  info: {
    flex: 1,
    gap: theme.space.xs,
  },
}));
