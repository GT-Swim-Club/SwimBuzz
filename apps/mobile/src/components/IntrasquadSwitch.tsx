import { Pressable, Switch, View } from "react-native"
import { Body, Muted, usePalette, useToast } from "@swimbuzz/ui"
import { spacing } from "@swimbuzz/tokens"
import { Icon } from "./Icon"

const INTRASQUAD_INFO = "Take sign-ups here and run the meet on the website. Times are unofficial (*), and only 25s count toward records."

/**
 * Staff switch for a meet setting; by default the one making a meet an intrasquad. `info` puts an
 * info icon beside the label that shows it as a toast when tapped (the touch stand-in for web's hover).
 */
export function IntrasquadSwitch({
  value,
  onChange,
  disabled,
  label = "Intrasquad",
  description = null,
  info = INTRASQUAD_INFO,
  compact = false,
}: {
  value: boolean
  onChange: (value: boolean) => void
  disabled?: boolean
  label?: string
  /** Line under the label; null for none. */
  description?: string | null
  /** Explanation behind the info icon; null for no icon. */
  info?: string | null
  /** No space below, for rows stacked in a sheet or form group. */
  compact?: boolean
}) {
  const c = usePalette()
  const { showToast } = useToast()
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        marginBottom: compact ? 0 : spacing.md,
        paddingVertical: compact ? spacing.xs : spacing.sm,
      }}
    >
      <View style={{ flex: 1, marginRight: spacing.md }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Body style={{ fontWeight: "600", flexShrink: 1 }}>{label}</Body>
          {info ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`About ${label}`}
              accessibilityHint={info}
              hitSlop={8}
              onPress={() => showToast(info, 5000)}
            >
              <Icon color={c.textTertiary} name="info" size={16} />
            </Pressable>
          ) : null}
        </View>
        {description ? <Muted>{description}</Muted> : null}
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ false: c.switchTrack, true: c.primary }}
        thumbColor={c.switchThumb}
      />
    </View>
  )
}
