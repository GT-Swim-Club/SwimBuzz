import { useMemo, useState } from "react"
import { Modal, Pressable, StyleSheet, Text, View } from "react-native"
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect"
import type { PracticeSummary } from "@swimbuzz/shared"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { usePalette, withAlpha } from "@swimbuzz/ui"
import {
  addUtcDays,
  addUtcMonths,
  monthCells,
  startOfUtcMonth,
  todayUtcKey,
  utcDayKey,
} from "../../lib/practice-calendar"
import { useThemePreference } from "../../lib/theme"
import { Icon } from "../Icon"
import { monthTitle, SwipeArea } from "./WeekRail"

const WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"]

/**
 * Jump to a week, like the web week rail's month popover: browse months (arrows or a swipe), see
 * which days have practices, and tap a day to show its week, which is shaded. It floats under the
 * month's name and looks like the phone's own date picker, which can't mark days. Mount it to open it.
 */
export function MonthPickerPopover({
  top,
  onClose,
  weekStart,
  byDay,
  onPickDay,
}: {
  /** The month name's bottom edge on screen. */
  top: number
  onClose: () => void
  weekStart: Date
  byDay: Map<string, PracticeSummary[]>
  onPickDay: (date: Date) => void
}) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const { colorScheme } = useThemePreference()
  // Liquid Glass on iOS 26, a solid card elsewhere.
  const glass = isLiquidGlassAvailable()
  const [month, setMonth] = useState(() => startOfUtcMonth(weekStart))

  const cells = useMemo(() => monthCells(month), [month])
  const weekKeys = useMemo(
    () => new Set(Array.from({ length: 7 }, (_, i) => utcDayKey(addUtcDays(weekStart, i)))),
    [weekStart]
  )
  const today = todayUtcKey()
  const title = monthTitle(month)

  return (
    <Modal transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close"
        onPress={onClose}
        style={StyleSheet.absoluteFill}
      />
      <SwipeArea
        onPrev={() => setMonth((shown) => addUtcMonths(shown, -1))}
        onNext={() => setMonth((shown) => addUtcMonths(shown, 1))}
        style={[styles.card, !glass && styles.solid, { top: top + spacing.xs }]}
      >
        {glass ? <GlassView colorScheme={colorScheme} style={[StyleSheet.absoluteFill, styles.glass]} /> : null}
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.title}>{`${title.primary} ${title.secondary}`}</Text>
          <View style={styles.nav}>
            {([-1, 1] as const).map((step) => (
              <Pressable
                key={step}
                accessibilityRole="button"
                accessibilityLabel={step < 0 ? "Previous month" : "Next month"}
                hitSlop={4}
                onPress={() => setMonth((shown) => addUtcMonths(shown, step))}
                style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}
              >
                <Icon name={step < 0 ? "chevronLeft" : "chevronRight"} size={22} color={c.accent} />
              </Pressable>
            ))}
          </View>
        </View>
        <View style={styles.week}>
          {WEEKDAYS.map((weekday, index) => (
            <Text key={index} style={styles.weekday}>
              {weekday}
            </Text>
          ))}
        </View>
        {Array.from({ length: cells.length / 7 }, (_, week) => (
          <View key={week} style={styles.week}>
            {cells.slice(week * 7, week * 7 + 7).map(({ date, inMonth }) => {
              const key = utcDayKey(date)
              const count = (byDay.get(key) ?? []).length
              const isToday = key === today
              const inShownWeek = weekKeys.has(key)
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={`${date.toLocaleDateString(undefined, {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                    timeZone: "UTC",
                  })}${count ? `, ${count} practice${count === 1 ? "" : "s"}` : ""}`}
                  onPress={() => {
                    onPickDay(date)
                    onClose()
                  }}
                  style={({ pressed }) => [
                    styles.cell,
                    inShownWeek && styles.cellShownWeek,
                  // One rounded band, not seven boxes.
                  inShownWeek && date.getUTCDay() === 0 && styles.weekStart,
                  inShownWeek && date.getUTCDay() === 6 && styles.weekEnd,
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={[styles.dayCircle, isToday && styles.dayCircleToday]}>
                    <Text
                      style={[
                        styles.day,
                        !inMonth && styles.dayMuted,
                        isToday && styles.dayToday,
                      ]}
                    >
                      {date.getUTCDate()}
                    </Text>
                  </View>
                  <View style={[styles.dot, count === 0 && styles.dotHidden]} />
                </Pressable>
              )
            })}
          </View>
        ))}
      </SwipeArea>
    </Modal>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    // Sized and spaced like the phone's own compact date picker.
    card: {
      left: spacing.md,
      maxWidth: 340,
      padding: spacing.sm,
      position: "absolute",
      right: spacing.md,
    },
    glass: { borderCurve: "continuous", borderRadius: 28 },
    solid: {
      backgroundColor: c.bgElevated,
      borderColor: c.borderSecondary,
      borderRadius: 28,
      borderWidth: StyleSheet.hairlineWidth,
      boxShadow: `0 12px 40px ${withAlpha("#000000", 0.3)}`,
    },
    header: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: spacing.xs,
      paddingLeft: spacing.xs,
    },
    title: { color: c.text, fontSize: 17, fontWeight: "600" },
    nav: { flexDirection: "row", gap: spacing.xs },
    navButton: { alignItems: "center", borderRadius: 20, height: 40, justifyContent: "center", width: 40 },
    pressed: { backgroundColor: c.bgHover },
    week: { flexDirection: "row" },
    weekday: {
      color: c.textTertiary,
      fontSize: 11,
      fontWeight: "600",
      paddingBottom: spacing.xxs,
      textAlign: "center",
      flex: 1,
    },
    cell: {
      alignItems: "center",
      paddingVertical: 2,
      flex: 1,
    },
    cellShownWeek: { backgroundColor: c.primaryBg },
    weekStart: { borderBottomLeftRadius: 14, borderTopLeftRadius: 14 },
    weekEnd: { borderBottomRightRadius: 14, borderTopRightRadius: 14 },
    dayCircle: {
      alignItems: "center",
      borderRadius: 18,
      height: 36,
      justifyContent: "center",
      width: 36,
    },
    dayCircleToday: { borderColor: c.primary, borderWidth: 1 },
    day: { color: c.text, fontSize: 19, fontVariant: ["tabular-nums"] },
    dayMuted: { color: c.textQuaternary },
    dayToday: { color: c.accent, fontWeight: "700" },
    dot: { backgroundColor: c.primary, borderRadius: 2, height: 4, marginBottom: 2, marginTop: 1, width: 4 },
    dotHidden: { opacity: 0 },
  })
}
