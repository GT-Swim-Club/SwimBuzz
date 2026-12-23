import type { ViewInstance } from "react-native"
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Animated, Easing, PanResponder, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native"
import type { PracticeSummary } from "@swimbuzz/shared"
import { radii, spacing, type ColorPalette } from "@swimbuzz/tokens"
import { usePalette } from "@swimbuzz/ui"
import type { PracticeCardLabel } from "../../lib/view-preferences"
import { addUtcDays, todayUtcKey, utcDayKey } from "../../lib/practice-calendar"
import type { MenuSection } from "../HeaderMenu"
import { Icon } from "../Icon"
import { EmptyDayRow, PracticeRailRow, RailPanel, type RowSelection } from "./PracticeRail"

export const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
]
const MONTH_SHORT_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** Like web's weekTitle: "November 2026", or "Nov – Dec 2026" for a week spanning two months. */
export function weekTitle(weekStart: Date) {
  const weekEnd = addUtcDays(weekStart, 6)
  const startMonth = weekStart.getUTCMonth()
  const endMonth = weekEnd.getUTCMonth()
  if (startMonth === endMonth) {
    return { primary: MONTH_NAMES[startMonth], secondary: String(weekStart.getUTCFullYear()) }
  }
  return {
    primary: `${MONTH_SHORT_NAMES[startMonth]} – ${MONTH_SHORT_NAMES[endMonth]}`,
    secondary: String(weekEnd.getUTCFullYear()),
  }
}

export function monthTitle(monthStart: Date) {
  return { primary: MONTH_NAMES[monthStart.getUTCMonth()], secondary: String(monthStart.getUTCFullYear()) }
}

/** The seven days shown in the week rail. */
export function weekDays(weekStart: Date) {
  return Array.from({ length: 7 }, (_, i) => addUtcDays(weekStart, i))
}

/**
 * Horizontal swipes on the week rail or month grid: left goes forward, right goes back. Only a
 * clearly sideways drag counts, so vertical scrolling and row taps are left alone.
 */
export function SwipeArea({
  onPrev,
  onNext,
  onSwipeEnd,
  children,
  style,
}: {
  onPrev: () => void
  onNext: () => void
  /** After every captured swipe: taking the touch cancels the page's own scroll mid-drag,
   * which can leave it pulled past its end, so the page uses this to settle it back. */
  onSwipeEnd?: () => void
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const handlers = useRef({ onPrev, onNext, onSwipeEnd })
  handlers.current = { onPrev, onNext, onSwipeEnd }
  const responder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) =>
        Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_, g) => {
        // Distance decides; speed only counts for a short flick the same way, so a long swipe
        // that wobbles back at the end doesn't go the wrong way.
        const left = g.dx <= -50 || (g.dx < 0 && g.vx <= -0.5)
        const right = g.dx >= 50 || (g.dx > 0 && g.vx >= 0.5)
        if (left) handlers.current.onNext()
        else if (right) handlers.current.onPrev()
        handlers.current.onSwipeEnd?.()
      },
      onPanResponderTerminate: () => handlers.current.onSwipeEnd?.(),
    })
  ).current
  return (
    <View style={style} {...responder.panHandlers}>
      {children}
    </View>
  )
}

/** "November 2026 ▾" (opens the month picker) with ‹ Today › — web's week rail header. */
export function RailHeader({
  title,
  onTitlePress,
  onPrev,
  onNext,
  onToday,
  isCurrent,
  prevLabel,
  nextLabel,
}: {
  title: { primary: string; secondary: string }
  /** Gets the title's bottom edge on screen, to open something under it. */
  onTitlePress?: (bottom: number) => void
  onPrev: () => void
  onNext: () => void
  onToday: () => void
  isCurrent: boolean
  prevLabel: string
  nextLabel: string
}) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const titleRef = useRef<ViewInstance>(null)
  const heading = (
    <Text numberOfLines={1} style={styles.title}>
      <Text style={styles.titlePrimary}>{title.primary}</Text>{" "}
      <Text style={styles.titleSecondary}>{title.secondary}</Text>
    </Text>
  )
  return (
    <View style={styles.header}>
      {onTitlePress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title.primary} ${title.secondary}, change month`}
          ref={titleRef}
          onPress={() => titleRef.current?.measureInWindow((_x, y, _w, height) => onTitlePress(y + height))}
          style={({ pressed }) => [styles.titleButton, pressed && styles.pressed]}
        >
          {heading}
          <Icon name="chevronDown" size={16} color={c.textTertiary} />
        </Pressable>
      ) : (
        <View style={styles.titleButton}>{heading}</View>
      )}
      <View style={styles.nav}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={prevLabel}
          hitSlop={6}
          onPress={onPrev}
          style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}
        >
          <Icon name="chevronLeft" size={20} color={c.textSecondary} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Today"
          hitSlop={6}
          onPress={onToday}
          style={({ pressed }) => [
            styles.todayButton,
            isCurrent && styles.todayCurrent,
            pressed && !isCurrent && styles.pressed,
          ]}
        >
          <Text style={[styles.todayText, isCurrent && styles.todayTextCurrent]}>Today</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={nextLabel}
          hitSlop={6}
          onPress={onNext}
          style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}
        >
          <Icon name="chevronRight" size={20} color={c.textSecondary} />
        </Pressable>
      </View>
    </View>
  )
}

type RailRowProps = {
  byDay: Map<string, PracticeSummary[]>
  activeTags: string[]
  cardLabel: PracticeCardLabel
  showDraft: boolean
  selectionFor: (id: string) => RowSelection
  onOpenPractice: (id: string) => void
  menuFor: (practice: PracticeSummary) => MenuSection[]
}

function WeekRows({ weekStart, ...props }: RailRowProps & { weekStart: Date }) {
  const today = todayUtcKey()
  return (
    <RailPanel fill>
      {weekDays(weekStart).map((date, dayIndex) => {
        const key = utcDayKey(date)
        const dayPractices = props.byDay.get(key) ?? []
        const weekday = WEEKDAY_NAMES[date.getUTCDay()]
        const isToday = key === today
        if (dayPractices.length === 0) {
          return (
            <EmptyDayRow
              key={key}
              weekday={weekday}
              dateNumber={date.getUTCDate()}
              isToday={isToday}
              first={dayIndex === 0}
              stretch
            />
          )
        }
        return dayPractices.map((practice, index) => (
          <PracticeRailRow
            key={practice.id}
            first={dayIndex === 0 && index === 0}
            showDate={index === 0}
            stretch
            practice={practice}
            dateTop={weekday}
            dateNumber={date.getUTCDate()}
            isToday={isToday}
            activeTags={props.activeTags}
            cardLabel={props.cardLabel}
            showDraft={props.showDraft}
            selection={props.selectionFor(practice.id)}
            onOpen={() => props.onOpenPractice(practice.id)}
            menu={props.menuFor(practice)}
          />
        ))
      })}
    </RailPanel>
  )
}

/** The week's rows, sliding in from the side when the week changes. */
export function WeekRail({ weekStart, ...props }: RailRowProps & { weekStart: Date }) {
  const [width, setWidth] = useState(0)
  const [shownStart, setShownStart] = useState(weekStart)
  const [leavingStart, setLeavingStart] = useState<Date | null>(null)
  const slide = useRef(new Animated.Value(0)).current
  const direction = useRef(1)
  const shownRef = useRef(weekStart)

  useEffect(() => {
    const from = shownRef.current
    if (from.getTime() === weekStart.getTime()) return

    const dir = weekStart.getTime() > from.getTime() ? 1 : -1
    direction.current = dir
    shownRef.current = weekStart
    setLeavingStart(from)
    setShownStart(weekStart)

    if (width === 0) {
      slide.setValue(0)
      setLeavingStart(null)
      return
    }

    slide.stopAnimation()
    slide.setValue(dir * width)
    Animated.timing(slide, {
      toValue: 0,
      duration: 320,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setLeavingStart(null)
    })
  }, [slide, weekStart, width])

  return (
    <View
      style={railStyles.viewport}
      onLayout={(event) => {
        const nextWidth = event.nativeEvent.layout.width
        if (nextWidth !== width) setWidth(nextWidth)
      }}
    >
      {leavingStart ? (
        <Animated.View
          pointerEvents="none"
          style={[
            railStyles.leaving,
            { transform: [{ translateX: Animated.subtract(slide, direction.current * width) }] },
          ]}
        >
          <WeekRows weekStart={leavingStart} {...props} />
        </Animated.View>
      ) : null}
      <Animated.View style={[railStyles.fill, { transform: [{ translateX: slide }] }]}>
        <WeekRows weekStart={shownStart} {...props} />
      </Animated.View>
    </View>
  )
}

const railStyles = StyleSheet.create({
  // The week fills the screen down to the tab bar; its rows share the height.
  viewport: { flexGrow: 1, overflow: "hidden" },
  fill: { flexGrow: 1 },
  leaving: { bottom: 0, left: 0, position: "absolute", right: 0, top: 0 },
})

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    header: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.xs,
      justifyContent: "space-between",
      marginBottom: spacing.sm,
    },
    titleButton: {
      alignItems: "center",
      borderRadius: radii.md,
      flexDirection: "row",
      flexShrink: 1,
      gap: 4,
      marginHorizontal: -spacing.xs,
      paddingHorizontal: spacing.xs,
      paddingVertical: 4,
    },
    title: { flexShrink: 1, fontSize: 20, letterSpacing: -0.3 },
    titlePrimary: { color: c.text, fontWeight: "700" },
    titleSecondary: { color: c.textTertiary, fontWeight: "500" },
    nav: { alignItems: "center", flexDirection: "row", gap: 2 },
    // Plain chevrons: no border, just the shared hover wash when pressed.
    navButton: {
      alignItems: "center",
      borderRadius: 16,
      height: 32,
      justifyContent: "center",
      width: 32,
    },
    todayButton: {
      borderColor: c.borderSecondary,
      borderRadius: 999,
      borderWidth: 1,
      height: 28,
      justifyContent: "center",
      paddingHorizontal: 12,
    },
    todayCurrent: { backgroundColor: c.primaryBg, borderColor: c.primary },
    todayText: { color: c.textSecondary, fontSize: 13, fontWeight: "600" },
    todayTextCurrent: { color: c.accent },
    pressed: { backgroundColor: c.bgHover },
  })
}
