import { useMemo, type ReactNode } from "react"
import { Pressable, StyleSheet, Text, View } from "react-native"
import {
  formatPracticeDistance,
  formatZonedInstantRange,
  type PracticeSummary,
} from "@swimbuzz/shared"
import { radii, spacing, type ColorPalette } from "@swimbuzz/tokens"
import { usePalette } from "@swimbuzz/ui"
import type { PracticeCardLabel } from "../../lib/view-preferences"
import { practiceYardage } from "../../lib/practice-calendar"
import { LongPressMenu, type MenuSection } from "../HeaderMenu"
import { Icon } from "../Icon"

/**
 * The practice rails of the Practices tab, mirroring the web sidebar's WeekRail and
 * PracticeListRail as one rounded list with hairline dividers: each row has a date column,
 * the title over its time (or tags), and a Private/Draft badge and distance on the right.
 * Days without a practice shrink to a slim dimmed line.
 */

/** Like web's showCardTags: tags replace the time when filtering by tag or when the card label is Tags. */
export function showCardTags(
  activeTags: string[],
  practiceTags: string[],
  cardLabel: PracticeCardLabel
) {
  return (activeTags.length > 0 || cardLabel === "tags") && practiceTags.length > 0
}

const NO_MENU: MenuSection[] = []

export type RowSelection = { checked: boolean; onToggle: () => void } | null

/** `fill` stretches the panel down the screen (the week rail), sharing the height among its rows. */
export function RailPanel({ children, fill = false }: { children: ReactNode; fill?: boolean }) {
  const styles = useRailStyles()
  return <View style={[styles.panel, fill && styles.panelFill]}>{children}</View>
}

/** Weekday (or month) in small caps over the date number; today's number sits in a gold circle. */
export function DateColumn({
  top,
  dateNumber,
  isToday,
  dimmed,
}: {
  top: string
  dateNumber: number
  isToday: boolean
  dimmed?: boolean
}) {
  const styles = useRailStyles()
  return (
    <View style={styles.dateColumn}>
      <Text style={styles.dateTop}>{top}</Text>
      {isToday ? (
        <View style={styles.todayCircle}>
          <Text style={styles.todayNumber}>{dateNumber}</Text>
        </View>
      ) : (
        <Text style={[styles.dateNumber, dimmed && styles.dateNumberDimmed]}>{dateNumber}</Text>
      )}
    </View>
  )
}

export function EmptyDayRow({
  weekday,
  dateNumber,
  isToday,
  first = false,
  stretch = false,
}: {
  weekday: string
  dateNumber: number
  isToday: boolean
  /** The first row in its panel has no divider above it. */
  first?: boolean
  /** Grow to share a filled panel's height (one share; a practice row takes two). */
  stretch?: boolean
}) {
  const styles = useRailStyles()
  return (
    <View
      accessible
      accessibilityLabel={`${weekday} ${dateNumber}, no practice posted`}
      style={[styles.row, styles.emptyRow, !first && styles.divided, stretch && styles.stretchEmpty]}
    >
      <View style={styles.emptyDate}>
        <Text style={styles.emptyWeekday}>{weekday}</Text>
        {isToday ? (
          <View style={styles.todayCircle}>
            <Text style={styles.todayNumber}>{dateNumber}</Text>
          </View>
        ) : (
          <Text style={styles.emptyNumber}>{dateNumber}</Text>
        )}
      </View>
      <Text numberOfLines={1} style={styles.emptyText}>
        No practice
      </Text>
    </View>
  )
}

export function PracticeRailRow({
  practice,
  dateTop,
  dateNumber,
  isToday,
  activeTags,
  cardLabel,
  showDraft,
  selection,
  onOpen,
  menu = NO_MENU,
  first = false,
  showDate = true,
  stretch = false,
}: {
  practice: PracticeSummary
  /** Weekday in the week rail, month in the list rail. */
  dateTop: string
  dateNumber: number
  isToday: boolean
  activeTags: string[]
  cardLabel: PracticeCardLabel
  showDraft: boolean
  selection: RowSelection
  onOpen: () => void
  /** Its long-press menu. */
  menu?: MenuSection[]
  /** The first row in its panel has no divider above it. */
  first?: boolean
  /** False for a day's second or later practice: the date column stays, blank. */
  showDate?: boolean
  /** Grow to share a filled panel's height (two shares to an empty day's one). */
  stretch?: boolean
}) {
  const c = usePalette()
  const styles = useRailStyles()
  const tags = practice.tags ?? []
  const yards = practiceYardage(practice)
  const range = formatZonedInstantRange(practice.startsAt, practice.endsAt, practice.timeZone)
  const subtitle = showCardTags(activeTags, tags, cardLabel)
    ? tags.join(", ")
    : `${range.time} ${range.abbrev}`
  const isPrivate = practice.visibility === "PRIVATE"
  const checked = selection?.checked ?? false

  return (
    <LongPressMenu sections={menu} style={stretch ? styles.stretchPractice : undefined}>
      <Pressable
        accessibilityRole={selection ? "checkbox" : "button"}
        accessibilityState={selection ? { checked } : undefined}
        accessibilityLabel={`${practice.title}, ${subtitle}`}
        onPress={selection ? selection.onToggle : onOpen}
        style={({ pressed }) => [
          styles.row,
          styles.practiceRow,
          stretch && styles.fill,
          !first && showDate && styles.divided,
          checked && styles.rowChecked,
          pressed && !checked && styles.rowPressed,
        ]}
      >
        {/* A day's later practices hang off its first: the divider starts past the date column. */}
        {!first && !showDate ? (
          <View pointerEvents="none" style={[styles.sameDayLine, selection && styles.sameDayLineSelecting]} />
        ) : null}
        {selection ? (
          <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
            {checked ? <Icon name="check" size={14} strokeWidth={3} color={c.accent} /> : null}
          </View>
        ) : null}
        {showDate ? (
          <DateColumn top={dateTop} dateNumber={dateNumber} isToday={isToday} />
        ) : (
          <View style={styles.dateColumn} />
        )}
        <View style={styles.body}>
          <Text numberOfLines={1} style={styles.title}>
            {practice.title}
          </Text>
          <Text numberOfLines={1} style={styles.subtitle}>
            {subtitle}
          </Text>
        </View>
        <View style={styles.trailing}>
          {isPrivate ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>Private</Text>
            </View>
          ) : showDraft && !practice.published ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>Draft</Text>
            </View>
          ) : null}
          {yards > 0 ? (
            <Text style={styles.distance}>{formatPracticeDistance(yards, practice.course)}</Text>
          ) : null}
        </View>
      </Pressable>
    </LongPressMenu>
  )
}

function useRailStyles() {
  const c = usePalette()
  return useMemo(() => makeStyles(c), [c])
}

// Wide enough for an empty day's inline "SUN 20" (or today's circle), so titles line up.
const DATE_COLUMN = 50

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    panel: {
      backgroundColor: c.bgContainer,
      borderColor: c.borderSecondary,
      borderRadius: 14,
      borderWidth: 1,
      overflow: "hidden",
    },
    panelFill: { flexGrow: 1 },
    stretchEmpty: { flexGrow: 1 },
    fill: { flex: 1 },
    stretchPractice: { flexGrow: 2 },
    row: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.sm,
      paddingHorizontal: spacing.sm,
    },
    practiceRow: { minHeight: 62, paddingVertical: 10 },
    // A hairline between rows; rows carry it on top so a day's rows read as one list.
    divided: { borderTopColor: c.borderSecondary, borderTopWidth: StyleSheet.hairlineWidth },
    sameDayLine: {
      backgroundColor: c.borderSecondary,
      height: StyleSheet.hairlineWidth,
      left: spacing.sm + DATE_COLUMN + spacing.sm,
      position: "absolute",
      right: 0,
      top: 0,
    },
    // Select mode puts a 20pt checkbox (plus a gap) before the date column.
    sameDayLineSelecting: { left: spacing.sm + 20 + spacing.sm + DATE_COLUMN + spacing.sm },
    rowPressed: { backgroundColor: c.bgHover },
    rowChecked: { backgroundColor: c.primaryBg },
    emptyRow: { minHeight: 40, paddingVertical: 6 },
    emptyDate: {
      alignItems: "center",
      flexDirection: "row",
      gap: 4,
      justifyContent: "center",
      width: DATE_COLUMN,
    },
    emptyWeekday: {
      color: c.textQuaternary,
      fontSize: 10,
      fontWeight: "600",
      textTransform: "uppercase",
    },
    emptyNumber: {
      color: c.textTertiary,
      fontSize: 13,
      fontVariant: ["tabular-nums"],
      fontWeight: "600",
    },
    emptyText: { color: c.textQuaternary, flex: 1, fontSize: 13 },
    checkbox: {
      alignItems: "center",
      backgroundColor: c.bgContainer,
      borderColor: c.borderSecondary,
      borderRadius: radii.xs,
      borderWidth: 1,
      height: 20,
      justifyContent: "center",
      width: 20,
    },
    checkboxChecked: { backgroundColor: c.primaryBg, borderColor: c.primary },
    dateColumn: { alignItems: "center", width: DATE_COLUMN },
    dateTop: {
      color: c.textTertiary,
      fontSize: 11,
      fontWeight: "600",
      textTransform: "uppercase",
    },
    dateNumber: {
      color: c.text,
      fontSize: 18,
      fontVariant: ["tabular-nums"],
      fontWeight: "600",
    },
    dateNumberDimmed: { color: c.textTertiary },
    todayCircle: {
      alignItems: "center",
      backgroundColor: c.primaryBg,
      borderColor: c.primary,
      borderWidth: 1,
      borderRadius: 12,
      height: 24,
      justifyContent: "center",
      marginTop: 1,
      minWidth: 24,
      paddingHorizontal: 5,
    },
    todayNumber: {
      color: c.accent,
      fontSize: 13,
      fontVariant: ["tabular-nums"],
      fontWeight: "700",
    },
    body: { flex: 1, minWidth: 0 },
    title: { color: c.text, fontSize: 16, fontWeight: "600" },
    subtitle: { color: c.textTertiary, fontSize: 13, marginTop: 2 },
    trailing: { alignItems: "flex-end", flexShrink: 0, gap: 4 },
    badge: {
      backgroundColor: c.primaryBg,
      borderColor: c.primaryBorder,
      borderRadius: 999,
      borderWidth: 1,
      paddingHorizontal: 6,
      paddingVertical: 1,
    },
    badgeText: {
      color: c.accent,
      fontSize: 10,
      fontWeight: "700",
      textTransform: "uppercase",
    },
    distance: {
      color: c.textSecondary,
      fontSize: 13,
      fontVariant: ["tabular-nums"],
      fontWeight: "500",
    },
  })
}
