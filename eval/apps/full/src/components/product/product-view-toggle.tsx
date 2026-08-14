import { SegmentedControl } from "@expo/ui/community/segmented-control";
import { StyleSheet } from "react-native-unistyles";

export type ProductViewMode = "list" | "grid";

const VALUES: ProductViewMode[] = ["list", "grid"];
const LABELS = ["List", "Grid"];

interface ProductViewToggleProps {
  mode: ProductViewMode;
  onChange: (mode: ProductViewMode) => void;
}

export function ProductViewToggle({ mode, onChange }: ProductViewToggleProps) {
  return (
    <SegmentedControl
      values={LABELS}
      selectedIndex={VALUES.indexOf(mode)}
      onValueChange={value => {
        const index = LABELS.indexOf(value);
        const next = VALUES[index];
        if (next !== undefined) onChange(next);
      }}
      style={styles.control}
    />
  );
}

const styles = StyleSheet.create(theme => ({
  control: {
    width: theme.space.xxxl * 3,
    height: theme.space.xxl,
  },
}));
