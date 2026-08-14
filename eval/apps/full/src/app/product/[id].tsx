import { Stack, useLocalSearchParams } from "expo-router";
import { ActivityIndicator, ScrollView, View } from "react-native";
import Animated, { FadeInUp } from "react-native-reanimated";
import { StyleSheet, UnistylesRuntime } from "react-native-unistyles";
import TurboImage from "react-native-turbo-image";
import { useProduct } from "@/api/products";
import { KeptHeartButton, RelatedProducts } from "@/components/product";
import { Text } from "@/components/ui/text";
import { buildHeroEntering, type HeroRect } from "@/modules/hero-transition";
import { formatError } from "@/utils/format-error";
import { formatPrice } from "@/utils/format-price";

const HERO_HEIGHT = 340;

const parseOrigin = (params: { ox?: string; oy?: string; ow?: string; oh?: string }): HeroRect | null => {
  const x = Number(params.ox);
  const y = Number(params.oy);
  const width = Number(params.ow);
  const height = Number(params.oh);

  if (![x, y, width, height].every(value => Number.isFinite(value))) return null;
  return { x, y, width, height };
};

export default function ProductDetailScreen() {
  const params = useLocalSearchParams<{
    id: string;
    thumbnail?: string;
    ox?: string;
    oy?: string;
    ow?: string;
    oh?: string;
  }>();
  const origin = parseOrigin(params);
  const heroEntering = buildHeroEntering(origin);

  const { data: product, isPending, isError, error } = useProduct({ id: params.id });

  const thumbnail = product?.thumbnail ?? params.thumbnail ?? "";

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
      <Animated.View entering={FadeInUp.duration(300).delay(80)} style={styles.body}>
        <View style={styles.titleRow}>
          <Text variant="title" style={styles.title}>
            {product.title}
          </Text>
          <KeptHeartButton
            item={{ id: String(product.id), title: product.title, price: product.price, thumbnail: product.thumbnail }}
            size={26}
            style={styles.keepButton}
          />
        </View>
        <Text variant="title" tone="accent">
          {formatPrice(product.price)}
        </Text>
        <Text tone="muted">
          {[product.brand, product.category].filter(Boolean).join(" · ")} · ★ {product.rating.toFixed(1)}
        </Text>
        <Text>{product.description}</Text>
        <RelatedProducts category={product.category} excludeId={product.id} />
      </Animated.View>
    );
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: true, headerTransparent: true, title: "" }} />
      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
      >
        <Animated.View entering={heroEntering} style={styles.hero}>
          {thumbnail.length > 0 ? (
            <TurboImage
              source={{ uri: thumbnail }}
              resize={UnistylesRuntime.screen.width}
              cachePolicy="dataCache"
              resizeMode="cover"
              style={StyleSheet.absoluteFill}
            />
          ) : null}
        </Animated.View>

        {renderBody()}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create((theme, rt) => ({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  content: {
    paddingBottom: rt.insets.bottom + theme.space.xxl,
  },
  hero: {
    width: "100%",
    height: HERO_HEIGHT,
    backgroundColor: theme.colors.surface,
    overflow: "hidden",
  },
  body: {
    gap: theme.space.sm,
    padding: theme.space.lg,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: theme.space.md,
  },
  title: {
    flex: 1,
  },
  keepButton: {
    paddingHorizontal: theme.space.xs,
  },
  centered: {
    alignItems: "center",
    justifyContent: "center",
    padding: theme.space.xl,
  },
}));
