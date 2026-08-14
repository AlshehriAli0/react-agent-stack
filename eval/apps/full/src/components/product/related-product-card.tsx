import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Text } from "@/components/ui/text";
import { formatPrice } from "@/utils/format-price";
import { KeptHeartButton } from "./kept-heart-button";
import { ProductCard } from "./product-card";

export const RELATED_CARD_WIDTH = 132;

interface RelatedProductCardProps {
  id: number;
  title: string;
  price: number;
  thumbnail: string;
}

export function RelatedProductCard({ id, title, price, thumbnail }: RelatedProductCardProps) {
  return (
    <ProductCard
      id={id}
      thumbnail={thumbnail}
      resize={RELATED_CARD_WIDTH}
      style={styles.card}
      imageStyle={styles.image}
    >
      <KeptHeartButton item={{ id: String(id), title, price, thumbnail }} size={16} style={styles.heart} />
      <View style={styles.info}>
        <Text variant="label" numberOfLines={1}>
          {title}
        </Text>
        <Text variant="caption" tone="muted">
          {formatPrice(price)}
        </Text>
      </View>
    </ProductCard>
  );
}

const styles = StyleSheet.create(theme => ({
  card: {
    width: RELATED_CARD_WIDTH,
  },
  image: {
    width: RELATED_CARD_WIDTH,
    height: RELATED_CARD_WIDTH,
    borderRadius: theme.radius.sm,
    borderCurve: theme.curve,
    overflow: "hidden",
    backgroundColor: theme.colors.surface,
  },
  heart: {
    position: "absolute",
    top: theme.space.xs,
    right: theme.space.xs,
  },
  info: {
    gap: theme.space.xs / 2,
    paddingTop: theme.space.xs,
  },
}));
