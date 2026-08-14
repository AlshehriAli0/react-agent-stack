import { useEffect } from "react";
import { View } from "react-native";
import { useSharedValue } from "react-native-reanimated";
import { StyleSheet } from "react-native-unistyles";
import { indexById, type Positions } from "@/modules/reorder";
import type { KeptItem } from "@/stores/kept-store";
import { KEPT_ROW_HEIGHT, KeptRow } from "./kept-row";

interface KeptReorderableListProps {
  items: KeptItem[];
  onReorder: (orderedIds: string[]) => void;
  onRemove: (id: string) => void;
}

export function KeptReorderableList({ items, onReorder, onRemove }: KeptReorderableListProps) {
  const idsKey = items.map(item => item.id).join("|");
  const positions = useSharedValue<Positions>(indexById(idsKey.length === 0 ? [] : idsKey.split("|")));

  useEffect(() => {
    positions.set(indexById(idsKey.length === 0 ? [] : idsKey.split("|")));
  }, [idsKey, positions]);

  return (
    <View style={styles.container(items.length * KEPT_ROW_HEIGHT)}>
      {items.map((item, index) => (
        <KeptRow
          key={item.id}
          item={item}
          index={index}
          count={items.length}
          positions={positions}
          onDragEnd={onReorder}
          onRemove={onRemove}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create(() => ({
  container: (height: number) => ({
    height,
  }),
}));
