import { SymbolView } from "expo-symbols";
import { useRef, useState } from "react";
import { View } from "react-native";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import { Pressable } from "@/components/ui/pressable";
import { TextInput, type TextInputRef } from "@/components/ui/text-input";

interface SearchBarProps {
  onChangeText: (text: string) => void;
  onClear: () => void;
  placeholder?: string;
}

export function SearchBar({ onChangeText, onClear, placeholder = "Search by name" }: SearchBarProps) {
  const inputRef = useRef<TextInputRef>(null);
  const [hasText, setHasText] = useState(false);
  const { theme } = useUnistyles();

  const handleChangeText = (text: string) => {
    setHasText(text.length > 0);
    onChangeText(text);
  };

  const handleClear = () => {
    inputRef.current?.clear();
    setHasText(false);
    onClear();
  };

  return (
    <View style={styles.wrapper}>
      <TextInput
        ref={inputRef}
        defaultValue=""
        onChangeText={handleChangeText}
        placeholder={placeholder}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        style={styles.input}
      />
      {hasText ? (
        <Pressable variant="ghost" style={styles.clearButton} onPress={handleClear} hitSlop={12}>
          <SymbolView
            name={{ ios: "xmark.circle.fill", android: "close" }}
            tintColor={theme.colors.textMuted}
            size={18}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create(theme => ({
  wrapper: {
    justifyContent: "center",
  },
  input: {
    paddingRight: theme.space.xxl,
  },
  clearButton: {
    position: "absolute",
    right: theme.space.sm,
    paddingHorizontal: theme.space.xs,
    paddingVertical: theme.space.xs,
    backgroundColor: "transparent",
  },
}));
