import { useMemo } from "react"
import { StyleSheet, Text, View } from "react-native"
import { type ColorPalette } from "@swimbuzz/tokens"
import { usePalette } from "@swimbuzz/ui"
import { choiceSection, NativeMenu } from "./HeaderMenu"
import { Icon } from "./Icon"

/** A small rounded button naming the current choice (a season), with a ⌄; opens the phone's own drop-down. */
export function FilterPill<T extends string>({
  label,
  accessibilityLabel,
  options,
  value,
  onPick,
  active = false,
}: {
  label: string
  accessibilityLabel: string
  options: ReadonlyArray<{ value: T; label: string }>
  value: T | null
  onPick: (value: T) => void
  /** Gold: the list is narrowed by this. */
  active?: boolean
}) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  return (
    <NativeMenu
      label={accessibilityLabel}
      sections={[choiceSection(options, value, onPick)]}
    >
      <View style={[styles.pill, active && styles.pillActive]}>
        <Text numberOfLines={1} style={[styles.pillText, active && styles.pillTextActive]}>
          {label}
        </Text>
        <Icon name="chevronDown" size={14} color={active ? c.accent : c.textTertiary} />
      </View>
    </NativeMenu>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    pill: {
      alignItems: "center",
      backgroundColor: c.bgContainer,
      borderColor: c.borderSecondary,
      borderRadius: 999,
      borderWidth: 1,
      flexDirection: "row",
      flexShrink: 0,
      gap: 4,
      height: 36,
      paddingLeft: 14,
      paddingRight: 10,
    },
    pillActive: { backgroundColor: c.primaryBg, borderColor: c.primaryBorder },
    pillText: { color: c.text, fontSize: 14, fontVariant: ["tabular-nums"], fontWeight: "600" },
    pillTextActive: { color: c.accent },
  })
}
