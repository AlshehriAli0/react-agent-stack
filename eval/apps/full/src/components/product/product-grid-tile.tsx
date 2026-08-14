import { StyleSheet, UnistylesRuntime } from "react-native-unistyles";
import { KeptHeartButton } from "./kept-heart-button";
import { ProductCard } from "./product-card";

export const GRID_COLUMNS = 3;

// why: a one-off decode-size hint for TurboImage, not a layout value that
// needs to react to rotation — see docs/styling.md#the-runtime.
const TILE_SIZE = Math.round(UnistylesRuntime.screen.width / GRID_COLUMNS);

interface ProductGridTileProps {
  id: number;
  title: string;
  price: number;
  thumbnail: string;
}

export function ProductGridTile({ id, title, price, thumbnail }: ProductGridTileProps) {
  return (
    <ProductCard id={id} thumbnail={thumbnail} resize={TILE_SIZE} style={styles.tile} imageStyle={styles.image}>
      <KeptHeartButton item={{ id: String(id), title, price, thumbnail }} size={16} style={styles.heart} />
    </ProductCard>
  );
}

const styles = StyleSheet.create(theme => ({
  tile: {
    aspectRatio: 1,
    padding: theme.space.xs / 2,
    flex: 1,
  },
  image: {
    flex: 1,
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
}));
