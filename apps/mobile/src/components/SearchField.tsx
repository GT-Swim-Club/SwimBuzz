import type { TextInputInstance } from "react-native"
import { useMemo, useRef, useState } from "react"
import { Pressable, StyleSheet, TextInput, type StyleProp, type ViewStyle } from "react-native"
import { type ColorPalette } from "@swimbuzz/tokens"
import { usePalette } from "@swimbuzz/ui"
import { useThemePreference } from "../lib/theme"
import { Icon } from "./Icon"

/** The app's search box: a rounded field with a search icon and a clear button. */
export function SearchField({
  value,
  onChange,
  placeholder,
  style,
}: {
  value: string
  onChange: (value: string) => void
  /** Also the field's spoken label, e.g. "Search meets". */
  placeholder: string
  style?: StyleProp<ViewStyle>
}) {
  const c = usePalette()
  const { colorScheme } = useThemePreference()
  const styles = useMemo(() => makeStyles(c), [c])
  const inputRef = useRef<TextInputInstance>(null)
  const [focused, setFocused] = useState(false)

  return (
    <Pressable
      accessible={false}
      onPress={() => inputRef.current?.focus()}
      style={[styles.wrap, focused && styles.wrapFocused, style]}
    >
      <Icon name="search" size={16} color={c.textTertiary} />
      <TextInput
        ref={inputRef}
        accessibilityLabel={placeholder}
        value={value}
        onChangeText={onChange}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder={placeholder}
        placeholderTextColor={c.textTertiary}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        keyboardAppearance={colorScheme}
        style={styles.input}
      />
      {value ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          hitSlop={8}
          onPress={() => onChange("")}
          style={({ pressed }) => [styles.clear, pressed && styles.pressed]}
        >
          <Icon name="x" size={14} color={c.textSecondary} />
        </Pressable>
      ) : null}
    </Pressable>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    wrap: {
      alignItems: "center",
      backgroundColor: c.bgContainer,
      borderColor: c.borderSecondary,
      borderRadius: 999,
      borderWidth: 1,
      flex: 1,
      flexDirection: "row",
      gap: 6,
      height: 38,
      minWidth: 0,
      paddingLeft: 12,
      paddingRight: 6,
    },
    wrapFocused: { borderColor: c.primary },
    input: { color: c.text, flex: 1, fontSize: 15, height: "100%", minWidth: 0, paddingVertical: 0 },
    clear: {
      alignItems: "center",
      backgroundColor: c.fill,
      borderRadius: 11,
      height: 22,
      justifyContent: "center",
      width: 22,
    },
    pressed: { backgroundColor: c.bgHover },
  })
}
