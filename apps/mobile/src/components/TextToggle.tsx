import { Text, type StyleProp, type ViewStyle } from "react-native"
import { usePalette } from "@swimbuzz/ui"
import { SegmentedOption, SegmentedToggle } from "./SegmentedToggle"

/** A full-width switch between a few short words (All / Women / Men). Labels stay on one line. */
export function TextToggle<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: ReadonlyArray<{ value: T; label: string; accessibilityLabel?: string }>
  value: T
  onChange: (value: T) => void
  style?: StyleProp<ViewStyle>
}) {
  const c = usePalette()
  return (
    <SegmentedToggle fill selectedIndex={options.findIndex((o) => o.value === value)} style={[{ alignSelf: "stretch" }, style]}>
      {options.map((option) => {
        const selected = option.value === value
        return (
          <SegmentedOption
            key={option.value}
            flex
            tight
            selected={selected}
            accessibilityLabel={option.accessibilityLabel ?? option.label}
            onPress={() => onChange(option.value)}
          >
            <Text
              numberOfLines={1}
              style={{ color: selected ? c.accent : c.textSecondary, fontSize: 14, fontWeight: "600" }}
            >
              {option.label}
            </Text>
          </SegmentedOption>
        )
      })}
    </SegmentedToggle>
  )
}
