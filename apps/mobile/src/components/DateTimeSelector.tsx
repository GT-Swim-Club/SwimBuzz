import { useMemo, type ReactNode } from "react"
import { Keyboard, Platform, Pressable, StyleSheet, Text, View } from "react-native"
import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker"
import {
  formatClockTime,
  US_TIME_ZONES,
  zoneAbbreviation,
  zoneDisplayName,
  zoneInstantOnDate,
} from "@swimbuzz/shared"
import { spacing } from "@swimbuzz/tokens"
import { usePalette } from "@swimbuzz/ui"
import { useThemePreference } from "../lib/theme"
import { choiceSection, NativeMenu } from "./HeaderMenu"
import { Icon } from "./Icon"

/**
 * Draws the row. On iOS it holds `control`, the phone's own date pill; on Android, where there's no
 * such thing, `control` is undefined and the row shows `display` ("" if none) and calls `open`.
 */
export type TriggerRenderer = (open: () => void, display: string, control?: ReactNode) => ReactNode

const MINUTE_STEP = 5
const DEFAULT_TIME = "09:00"

const pad = (value: number) => String(value).padStart(2, "0")

/** "2026-12-22" as that day on this phone (noon, clear of clock changes), or null. */
function parseDate(value: string | undefined): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "")
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12) : null
}

function dateValue(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** "19:30" as that time on a fixed day, or null. Only its clock time is ever read back. */
function parseTime(value: string | undefined): Date | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value ?? "")
  return match ? new Date(2026, 0, 15, Number(match[1]), Number(match[2])) : null
}

function timeValue(date: Date) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/**
 * A row with the phone's own picker: on iOS a pill that opens a floating calendar or time wheel, as
 * in Apple's apps; on Android the system dialog.
 */
function PickerRow({
  mode,
  value,
  fallback,
  minimum,
  display,
  placeholder,
  onPick,
  onClear,
  renderTrigger,
}: {
  mode: "date" | "time"
  value: Date | null
  /** Where an empty one starts; opening it on iOS picks this, as what's shown is what's set. */
  fallback: Date
  minimum?: Date
  display: string
  /** Shown while empty, e.g. "Optional". */
  placeholder: string
  onPick: (date: Date) => void
  onClear?: () => void
  renderTrigger: TriggerRenderer
}) {
  const c = usePalette()
  const { colorScheme } = useThemePreference()

  if (Platform.OS === "android") {
    const open = () => {
      Keyboard.dismiss()
      DateTimePickerAndroid.open({
        mode,
        value: value ?? fallback,
        minimumDate: mode === "date" ? minimum : undefined,
        onValueChange: (_, date) => {
          // Android's clock has no earliest time, so an earlier one becomes the earliest.
          onPick(mode === "time" && minimum && date < minimum ? minimum : date)
        },
        ...(onClear && value ? { neutralButton: { label: "Clear" }, onNeutralButtonPress: onClear } : null),
      })
    }
    return renderTrigger(open, display)
  }

  return renderTrigger(
    () => {},
    display,
    <View style={styles.control}>
      {value && onClear ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Clear" hitSlop={10} onPress={onClear}>
          {({ pressed }) => <Icon name="x" size={15} color={pressed ? c.text : c.textTertiary} />}
        </Pressable>
      ) : null}
      {/* The same touch that opens an empty one's calendar fills it in, so it takes a single tap. */}
      <View
        onTouchEnd={() => {
          Keyboard.dismiss()
          if (!value) onPick(fallback)
        }}
      >
        {value ? null : (
          <Text numberOfLines={1} style={[styles.placeholder, { color: c.textTertiary }]}>
            {placeholder}
          </Text>
        )}
        <DateTimePicker
          mode={mode}
          display="compact"
          value={value ?? fallback}
          minimumDate={minimum}
          minuteInterval={mode === "time" ? MINUTE_STEP : undefined}
          accentColor={c.accent}
          themeVariant={colorScheme}
          onValueChange={(_, date) => onPick(date)}
          // Still there to be tapped while empty: iOS ignores touches on fully clear views.
          style={value ? undefined : styles.unset}
        />
      </View>
    </View>
  )
}

/** A day, as "YYYY-MM-DD". */
export function DateSelector({
  value,
  onChange,
  optional = false,
  min,
  placeholder = "Choose",
  renderTrigger,
}: {
  value: string
  onChange: (value: string) => void
  /** Can be cleared again. */
  optional?: boolean
  /** Earliest day (inclusive). */
  min?: string
  placeholder?: string
  renderTrigger: TriggerRenderer
}) {
  const date = parseDate(value)
  const minimum = parseDate(min) ?? undefined
  return (
    <PickerRow
      mode="date"
      value={date}
      fallback={minimum ?? new Date()}
      minimum={minimum}
      display={
        date?.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" }) ?? ""
      }
      placeholder={placeholder}
      onPick={(next) => onChange(dateValue(next))}
      onClear={optional ? () => onChange("") : undefined}
      renderTrigger={renderTrigger}
    />
  )
}

/** A clock time, as "HH:MM". */
export function TimeSelector({
  value,
  onChange,
  optional = false,
  after,
  placeholder = "Choose",
  renderTrigger,
}: {
  value: string
  onChange: (value: string) => void
  /** Can be cleared again. */
  optional?: boolean
  /** It has to be later than this time. */
  after?: string
  placeholder?: string
  renderTrigger: TriggerRenderer
}) {
  const start = parseTime(after)
  const minimum = start ? new Date(start.getTime() + MINUTE_STEP * 60_000) : undefined
  return (
    <PickerRow
      mode="time"
      value={parseTime(value)}
      fallback={minimum ?? parseTime(DEFAULT_TIME)!}
      // Nothing is later than the day's last few minutes.
      minimum={minimum && minimum.getDate() === start?.getDate() ? minimum : undefined}
      display={parseTime(value) ? formatClockTime(value) : ""}
      placeholder={placeholder}
      onPick={(next) => onChange(timeValue(next))}
      onClear={optional ? () => onChange("") : undefined}
      renderTrigger={renderTrigger}
    />
  )
}

function timeZoneOptionLabel(zone: string, date?: string) {
  const instant = zoneInstantOnDate(date, zone)
  return `${zoneDisplayName(zone, instant)} (${zoneAbbreviation(zone, instant)})`
}

/**
 * Time zone picker for Practice/Meet forms — options limited to `US_TIME_ZONES`. Labels are
 * evaluated on `date` ("YYYY-MM-DD") so they show EST etc. when it falls outside DST.
 */
export function TimeZoneSelector({
  label,
  value,
  onChange,
  date,
  renderTrigger,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  date?: string
  renderTrigger: TriggerRenderer
}) {
  const zones = useMemo(
    () => (value && !US_TIME_ZONES.includes(value) ? [...US_TIME_ZONES, value] : US_TIME_ZONES),
    [value]
  )
  const display = value ? timeZoneOptionLabel(value, date) : ""
  return (
    <NativeMenu
      label={`${label}: ${display || "Select a time zone"}`}
      sections={[
        choiceSection(
          zones.map((zone) => ({ value: zone, label: timeZoneOptionLabel(zone, date) })),
          value,
          onChange
        ),
      ]}
    >
      {/* The native menu button sits on top, so the trigger's own press does nothing. */}
      {renderTrigger(() => {}, display)}
    </NativeMenu>
  )
}

const styles = StyleSheet.create({
  control: { alignItems: "center", flexDirection: "row", gap: spacing.xs },
  placeholder: { fontSize: 16, position: "absolute", right: 0, top: 7 },
  unset: { opacity: 0.011 },
})
