import { useRef, useState, type ReactNode } from "react"
import { Animated, Easing, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect"
import { spacing } from "@swimbuzz/tokens"
import { useThemePreference } from "../lib/theme"
import { GlassBubble } from "./GlassBubble"
import { SearchField } from "./SearchField"
import { ToolbarButton } from "./TabToolbar"

const BUTTON_WIDTH = 40
const EXPAND_MS = 220

/**
 * A row of buttons led by a search button, which opens into a search box over the whole row; the
 * others (`children`, on the right) come back once it's closed, from its X or by leaving it empty.
 * Liquid Glass where there is any.
 */
export function ExpandingSearch({
  value,
  onChange,
  placeholder,
  children,
  style,
}: {
  value: string
  onChange: (value: string) => void
  /** Also the button's spoken label, e.g. "Search athletes or events". */
  placeholder: string
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const { colorScheme } = useThemePreference()
  const glass = isLiquidGlassAvailable()
  const [open, setOpen] = useState(Boolean(value))
  const [rowWidth, setRowWidth] = useState(0)
  const [expanded] = useState(() => new Animated.Value(value ? 1 : 0))

  const closing = useRef(false)
  function animate(toValue: number, onDone?: () => void) {
    Animated.timing(expanded, {
      toValue,
      duration: EXPAND_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start(({ finished }) => finished && onDone?.())
  }
  function expand() {
    closing.current = false
    setOpen(true)
    animate(1)
  }
  function close() {
    if (closing.current) return
    closing.current = true
    onChange("")
    animate(0, () => setOpen(false))
  }

  const button = <ToolbarButton icon="search" label={placeholder} onPress={expand} />
  return (
    <View onLayout={({ nativeEvent }) => setRowWidth(nativeEvent.layout.width)} style={[styles.row, style]}>
      {open ? (
        <Animated.View
          style={[
            styles.field,
            { width: expanded.interpolate({ inputRange: [0, 1], outputRange: [BUTTON_WIDTH, Math.max(BUTTON_WIDTH, rowWidth)] }) },
          ]}
        >
          {glass ? <GlassView colorScheme={colorScheme} style={[StyleSheet.absoluteFill, styles.glass]} /> : null}
          <SearchField
            style={glass && styles.onGlass}
            autoFocus={!value}
            value={value}
            onChange={onChange}
            placeholder={placeholder}
            onClose={close}
            onBlur={() => {
              if (!value.trim()) close()
            }}
          />
        </Animated.View>
      ) : (
        <>
          {glass ? <GlassBubble size={BUTTON_WIDTH}>{button}</GlassBubble> : button}
          <View style={styles.others}>{children}</View>
        </>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { alignItems: "center", flexDirection: "row", height: BUTTON_WIDTH, marginBottom: spacing.sm },
  others: { alignItems: "center", flex: 1, flexDirection: "row", gap: spacing.xs, justifyContent: "flex-end" },
  glass: { borderRadius: 19 },
  onGlass: { backgroundColor: "transparent" },
  field: { flexDirection: "row", overflow: "hidden" },
})
