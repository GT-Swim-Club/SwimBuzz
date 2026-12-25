import { useMemo, useRef } from "react"
import { Platform, Pressable, StyleSheet, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { TIME_PAD_ROWS } from "@swimbuzz/shared"
import { type ColorPalette } from "@swimbuzz/tokens"
import { usePalette } from "@swimbuzz/ui"
import { Icon } from "../Icon"

/** How much of the screen the keys take, above the tab bar. */
export const TIME_PAD_HEIGHT = 40 + 4 * 48 + 3 * 6 + 6

const LABELS: Record<string, string> = { "<": "Delete", ":": "Colon", ".": "Decimal point" }

/** A number pad with a colon, which the phone's own doesn't have, along the bottom of the screen in its place. */
export function TimePad({ onKey, onDone }: { onKey: (key: string) => void; onDone: () => void }) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const insets = useSafeAreaInsets()
  /** The key went in on the way down; VoiceOver only presses. */
  const pressedIn = useRef(false)
  // Clear of the floating tab bar on iOS, which the inset counts; on Android the screen already ends above it.
  const paddingBottom = Platform.OS === "ios" ? insets.bottom + 6 : 6
  return (
    <View style={[styles.pad, { paddingBottom }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Done"
        onPress={onDone}
        style={({ pressed }) => [styles.done, pressed && styles.pressed]}
      >
        <Icon name="check" size={24} color={c.accent} />
      </Pressable>
      {TIME_PAD_ROWS.map((row) => (
        <View key={row.join("")} style={styles.row}>
          {row.map((shared) => (
            <View key={shared} style={styles.space}>
              {[...shared].map((key) => (
                <Pressable
                  key={key}
                  accessibilityRole="keyboardkey"
                  accessibilityLabel={LABELS[key] ?? key}
                  // On the way down, like a keyboard.
                  onPressIn={() => {
                    pressedIn.current = true
                    onKey(key)
                  }}
                  onPress={() => {
                    if (!pressedIn.current) onKey(key)
                    pressedIn.current = false
                  }}
                  onPressOut={() => setTimeout(() => (pressedIn.current = false), 0)}
                  style={({ pressed }) => [styles.key, pressed && styles.pressed]}
                >
                  {key === "<" ? <Icon name="backspace" size={24} color={c.text} /> : <Text style={styles.keyText}>{key}</Text>}
                </Pressable>
              ))}
            </View>
          ))}
        </View>
      ))}
    </View>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    pad: {
      backgroundColor: c.bgLayout,
      borderTopColor: c.borderSecondary,
      borderTopWidth: StyleSheet.hairlineWidth,
      bottom: 0,
      gap: 6,
      left: 0,
      paddingHorizontal: 6,
      position: "absolute",
      right: 0,
    },
    // The gap to the keys is its own, so it's pulled back out.
    done: { alignItems: "center", alignSelf: "flex-end", borderRadius: 8, height: 40, justifyContent: "center", marginBottom: -6, width: 56 },
    row: { flexDirection: "row", gap: 6 },
    space: { flex: 1, flexDirection: "row", gap: 6 },
    key: {
      alignItems: "center",
      backgroundColor: c.bgContainer,
      borderColor: c.borderSecondary,
      borderRadius: 8,
      borderWidth: 1,
      flex: 1,
      height: 48,
      justifyContent: "center",
    },
    pressed: { backgroundColor: c.bgHover },
    keyText: { color: c.text, fontSize: 24, fontVariant: ["tabular-nums"] },
  })
}
