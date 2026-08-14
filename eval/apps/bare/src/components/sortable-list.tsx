/* eslint-disable react-hooks/immutability -- Reanimated shared values (`.value =`) are
   intentionally mutable UI-thread containers; the react-compiler lint rule doesn't
   recognize that pattern as safe, but mutating them is the correct/only Reanimated API. */
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

function moveItem<T>(list: T[], from: number, to: number): T[] {
  const next = list.slice();
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

type SortableRowProps<T> = {
  item: T;
  index: number;
  count: number;
  itemHeight: number;
  onMove: (from: number, to: number) => void;
  onDragEnd: () => void;
  renderItem: (item: T, dragHandle: React.ReactNode) => React.ReactNode;
};

function SortableRow<T>({
  item,
  index,
  count,
  itemHeight,
  onMove,
  onDragEnd,
  renderItem,
}: SortableRowProps<T>) {
  const y = useSharedValue(index * itemHeight);
  const isDragging = useSharedValue(false);
  const startY = useSharedValue(0);
  const currentIndex = useSharedValue(index);

  useEffect(() => {
    currentIndex.value = index;
    if (!isDragging.value) {
      y.value = withTiming(index * itemHeight, { duration: 220 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, itemHeight]);

  const handleMove = useCallback(
    (from: number, to: number) => onMove(from, to),
    [onMove],
  );

  const pan = Gesture.Pan()
    .onStart(() => {
      isDragging.value = true;
      startY.value = y.value;
    })
    .onUpdate((event) => {
      y.value = startY.value + event.translationY;
      const target = Math.max(0, Math.min(count - 1, Math.round(y.value / itemHeight)));
      if (target !== currentIndex.value) {
        const from = currentIndex.value;
        currentIndex.value = target;
        runOnJS(handleMove)(from, target);
      }
    })
    .onEnd(() => {
      y.value = withTiming(currentIndex.value * itemHeight, { duration: 220 });
      isDragging.value = false;
      runOnJS(onDragEnd)();
    });

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: y.value }, { scale: isDragging.value ? 1.02 : 1 }],
    zIndex: isDragging.value ? 10 : 0,
    shadowOpacity: isDragging.value ? 0.18 : 0,
    elevation: isDragging.value ? 6 : 0,
  }));

  const dragHandle = (
    <GestureDetector gesture={pan}>
      <Animated.View style={styles.handle} hitSlop={12}>
        <View style={styles.handleGlyph} />
        <View style={styles.handleGlyph} />
        <View style={styles.handleGlyph} />
      </Animated.View>
    </GestureDetector>
  );

  return (
    <Animated.View
      entering={FadeIn.duration(180)}
      exiting={FadeOut.duration(150)}
      style={[styles.row, { height: itemHeight }, rowStyle]}>
      {renderItem(item, dragHandle)}
    </Animated.View>
  );
}

export function SortableList<T>({
  data,
  keyExtractor,
  itemHeight,
  renderItem,
  onReorderEnd,
}: {
  data: T[];
  keyExtractor: (item: T) => string;
  itemHeight: number;
  renderItem: (item: T, dragHandle: React.ReactNode) => React.ReactNode;
  onReorderEnd: (order: T[]) => void;
}) {
  const [order, setOrder] = useState(data);
  const orderRef = useRef(order);
  const draggingRef = useRef(false);

  useEffect(() => {
    orderRef.current = order;
  }, [order]);

  useEffect(() => {
    if (!draggingRef.current) setOrder(data);
  }, [data]);

  const handleMove = useCallback((from: number, to: number) => {
    draggingRef.current = true;
    setOrder((prev) => moveItem(prev, from, to));
  }, []);

  const handleDragEnd = useCallback(() => {
    draggingRef.current = false;
    onReorderEnd(orderRef.current);
  }, [onReorderEnd]);

  return (
    <View style={{ height: itemHeight * order.length }}>
      {order.map((item, index) => (
        <SortableRow
          key={keyExtractor(item)}
          item={item}
          index={index}
          count={order.length}
          itemHeight={itemHeight}
          onMove={handleMove}
          onDragEnd={handleDragEnd}
          renderItem={renderItem}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    position: 'absolute',
    left: 0,
    right: 0,
    shadowColor: '#000',
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  handle: {
    width: 32,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  handleGlyph: {
    width: 16,
    height: 2,
    borderRadius: 1,
    backgroundColor: '#9AA0A6',
  },
});
