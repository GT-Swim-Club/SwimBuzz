import type { ComponentType } from "react"
import { Text, type ColorValue, type StyleProp, type ViewProps, type ViewStyle } from "react-native"
import { requireNativeView, requireOptionalNativeModule } from "expo"
import { softGoldToggle, usePalette } from "@swimbuzz/ui"
import { SegmentedOption, SegmentedToggle } from "./SegmentedToggle"

type NativeToggleProps = ViewProps & {
  labels: string[]
  selectedIndex: number
  textColor: ColorValue
  selectedTextColor: ColorValue
  pillColor: ColorValue
  onSelect: (event: { nativeEvent: { index: number } }) => void
}

/** iOS only (modules/segmented-toggle); null on Android and in builds from before it was added. */
const NativeToggle: ComponentType<NativeToggleProps> | null = requireOptionalNativeModule("SegmentedToggle")
  ? requireNativeView<NativeToggleProps>("SegmentedToggle")
  : null

/**
 * A full-width switch between a few short words (All / Women / Men). Labels stay on one line.
 * On iOS it's Apple's segmented control, whose Liquid Glass pill can be dragged along.
 */
export function TextToggle<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: ReadonlyArray<{ value: T; label: string }>
  value: T
  onChange: (value: T) => void
  style?: StyleProp<ViewStyle>
}) {
  const c = usePalette()
  const selectedIndex = options.findIndex((o) => o.value === value)
  if (NativeToggle) {
    return (
      <NativeToggle
        labels={options.map((o) => o.label)}
        selectedIndex={selectedIndex}
        textColor={c.textSecondary}
        selectedTextColor={c.accent}
        pillColor={softGoldToggle(c).backgroundColor}
        onSelect={({ nativeEvent }) => {
          const next = options[nativeEvent.index]
          if (next && next.value !== value) onChange(next.value)
        }}
        style={[{ alignSelf: "stretch", height: 40 }, style]}
      />
    )
  }
  return (
    <SegmentedToggle fill selectedIndex={selectedIndex} style={[{ alignSelf: "stretch" }, style]}>
      {options.map((option) => {
        const selected = option.value === value
        return (
          <SegmentedOption
            key={option.value}
            flex
            tight
            selected={selected}
            accessibilityLabel={option.label}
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
