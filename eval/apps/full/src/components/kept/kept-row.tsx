import { SymbolView } from "expo-symbols";
import { View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from "react-native-reanimated";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import { scheduleOnRN } from "react-native-worklets";
import TurboImage from "react-native-turbo-image";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { positionsToOrderedIds, swapPositions, type Positions } from "@/modules/reorder";
import type { KeptItem } from "@/stores/kept-store";
import { formatPrice } from "@/utils/format-price";

export const KEPT_ROW_HEIGHT = 76;

const SPRING = { dampingRatio: 1, duration: 350 } as const;

interface KeptRowProps {
  item: KeptItem;
  index: number;
  count: number;
  positions: SharedValue<Positions>;
  onDragEnd: (orderedIds: string[]) => void;
  onRemove: (id: string) => void;
}

export function KeptRow({ item, index, count, positions, onDragEnd, onRemove }: KeptRowProps) {
  const { theme } = useUnistyles();
  const translateY = useSharedValue(index * KEPT_ROW_HEIGHT);
  const startY = useSharedValue(0);
  const isDragging = useSharedValue(false);

  useAnimatedReaction(
    () => positions.get()[item.id] ?? index,
    (currentIndex, previousIndex) => {
      if (previousIndex !== null && currentIndex !== previousIndex && !isDragging.get()) {
        translateY.set(withSpring(currentIndex * KEPT_ROW_HEIGHT, SPRING));
      }
    },
  );

  const pan = Gesture.Pan()
    .activateAfterLongPress(200)
    .onStart(() => {
      isDragging.set(true);
      startY.set(translateY.get());
    })
    .onUpdate(e => {
      const nextY = startY.get() + e.translationY;
      translateY.set(nextY);

      const currentIndex = positions.get()[item.id] ?? index;
      const targetIndex = Math.min(count - 1, Math.max(0, Math.round(nextY / KEPT_ROW_HEIGHT)));

      if (targetIndex !== currentIndex) {
        positions.set(swapPositions(positions.get(), item.id, targetIndex));
      }
    })
    .onEnd(() => {
      const finalIndex = positions.get()[item.id] ?? index;
      translateY.set(withSpring(finalIndex * KEPT_ROW_HEIGHT, SPRING));
      scheduleOnRN(onDragEnd, positionsToOrderedIds(positions.get()));
    })
    .onFinalize(() => {
      isDragging.set(false);
    });

  const rowAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.get() }],
    zIndex: isDragging.get() ? 1 : 0,
    boxShadow: isDragging.get() ? "0px 6px 16px rgba(0, 0, 0, 0.3)" : "none",
  }));

  return (
    <Animated.View entering={FadeIn} exiting={FadeOut.duration(150)} style={[styles.row, rowAnimatedStyle]}>
      <TurboImage
        source={{ uri: item.thumbnail }}
        resize={48}
        cachePolicy="dataCache"
        resizeMode="cover"
        style={styles.thumbnail}
      />
      <View style={styles.info}>
        <Text variant="body" numberOfLines={1}>
          {item.title}
        </Text>
        <Text variant="label" tone="muted">
          {formatPrice(item.price)}
        </Text>
      </View>
      <Pressable
        variant="ghost"
        onPress={() => {
          onRemove(item.id);
        }}
        hitSlop={8}
        style={styles.iconButton}
      >
        <SymbolView name={{ ios: "xmark", android: "close" }} tintColor={theme.colors.textMuted} size={16} />
      </Pressable>
      <GestureDetector gesture={pan}>
        <Animated.View style={styles.dragHandle} hitSlop={8}>
          <SymbolView
            name={{ ios: "line.3.horizontal", android: "menu" }}
            tintColor={theme.colors.textMuted}
            size={18}
          />
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
}

const styles = StyleSheet.create(theme => ({
  row: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: KEPT_ROW_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.space.md,
    paddingHorizontal: theme.space.lg,
    paddingVertical: theme.space.sm,
    backgroundColor: theme.colors.background,
  },
  thumbnail: {
    width: 48,
    height: 48,
    borderRadius: theme.radius.sm,
    borderCurve: theme.curve,
    backgroundColor: theme.colors.surface,
  },
  info: {
    flex: 1,
    gap: theme.space.xs,
  },
  iconButton: {
    paddingVertical: theme.space.xs,
    paddingHorizontal: theme.space.xs,
    backgroundColor: "transparent",
  },
  dragHandle: {
    paddingVertical: theme.space.sm,
    paddingHorizontal: theme.space.xs,
  },
}));
