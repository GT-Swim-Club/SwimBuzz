import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { Animated, PanResponder, Pressable, StyleSheet, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { groupEventTitles } from "@swimbuzz/shared"
import { radii, spacing, type ColorPalette } from "@swimbuzz/tokens"
import { usePalette, withAlpha } from "@swimbuzz/ui"
import { selectionTick } from "../lib/haptics"
import { useTabBarScrollPadding } from "../lib/tab-bar"

/** One rail entry: a letter ("B") or an event number ("12"). */
export type JumpRailItem = {
  key: string
  label: string
  /** The entry's name, e.g. "Women 200 Free", which expands out beside its label on touch. */
  dragLabel?: string
  /** Nothing is listed under it: it jumps to the next entry that has something. */
  empty?: boolean
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("")

/** "A"–"Z" for a last name (or "Last, First"), or "#" when it doesn't start with a letter. */
export function jumpLetter(name: string): string {
  const first = name.trim().charAt(0).toUpperCase()
  return /[A-Z]/.test(first) ? first : "#"
}

/** A–Z, plus "#" if any name needs it, from the letters that have someone under them. */
export function letterRailItems(present: ReadonlySet<string>): JumpRailItem[] {
  const letters = present.has("#") ? [...LETTERS, "#"] : LETTERS
  return letters.map((letter) => ({ key: letter, label: letter, empty: !present.has(letter) }))
}

/**
 * Which entry the list is scrolled to, for the rail to highlight. Kept outside React state so a
 * change redraws only the rail, not the whole list with it.
 */
export type RailPosition = {
  get: () => string | null
  set: (key: string | null) => void
  subscribe: (listener: () => void) => () => void
}

export function useRailPosition(): RailPosition {
  const [position] = useState<RailPosition>(() => {
    let current: string | null = null
    const listeners = new Set<() => void>()
    return {
      get: () => current,
      set: (key) => {
        if (key === current) return
        current = key
        listeners.forEach((listener) => listener())
      },
      subscribe: (listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
    }
  })
  return position
}

const ITEM_MAX = 17
const ITEM_MIN = 11
/** The rail sits in the page's right margin; touches count a little further in. */
const RAIL_WIDTH = spacing.md
const TOUCH_WIDTH = 28
/** How far the names slide out from the labels, and for how long. */
const EXPAND_SLIDE = 32
const EXPAND_MS = 180

/**
 * The web's jump rail: letters (or event numbers) down the right edge of a long list. Tap one, or
 * press and drag along them, and the list jumps as the finger crosses each, with a bubble naming
 * where it is. Render it over the scroll view, as a sibling. When there are too many to fit, only
 * some labels are drawn, but a drag still stops at every one.
 *
 * When the entries have names (`dragLabel`), touching the rail expands it to the left into a card
 * with every name beside its label (a women's and men's event side by side share one name across
 * their two rows), instead of the bubble. A drag collapses it on release; a tap
 * leaves it expanded to pick from.
 */
export function JumpRail({
  label,
  items,
  position,
  onJump,
}: {
  label: string
  items: JumpRailItem[]
  position: RailPosition
  /** `animated` is false during a drag, so the list keeps up with the finger. */
  onJump: (key: string, animated: boolean) => void
}) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const insets = useSafeAreaInsets()
  const tabBarPad = useTabBarScrollPadding()
  const [space, setSpace] = useState(0)
  const [active, setActive] = useState<number | null>(null)
  const [expanded, setExpanded] = useState(false)
  const scrolledTo = useSyncExternalStore(position.subscribe, position.get)

  const itemHeight = Math.max(ITEM_MIN, Math.min(ITEM_MAX, space / Math.max(1, items.length)))
  const height = Math.min(space, itemHeight * items.length)
  // Draw every nth label once they no longer fit at the smallest size.
  const every = Math.max(1, Math.ceil((items.length * ITEM_MIN) / Math.max(1, height)))

  const showNames = expanded && items.some((item) => item.dragLabel)
  const latest = useRef({ items, height, onJump, showNames })
  latest.current = { items, height, onJump, showNames }
  // For the touch under way: whether the rail was already expanded, and whether it became a drag.
  const press = useRef({ wasOpen: false, dragged: false })
  const [slide] = useState(() => new Animated.Value(0))
  useEffect(() => {
    slide.setValue(0)
    if (showNames) Animated.timing(slide, { toValue: 1, duration: EXPAND_MS, useNativeDriver: true }).start()
  }, [showNames, slide])
  const activeRef = useRef<number | null>(null)
  const startY = useRef(0)

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        startY.current = e.nativeEvent.locationY
        press.current = { wasOpen: latest.current.showNames, dragged: false }
        setExpanded(true)
        moveTo(startY.current, true)
      },
      onPanResponderMove: (_, g) => moveTo(startY.current + g.dy, false),
      onPanResponderRelease: () => {
        end()
        // A drag has arrived where it was going; a first tap leaves the names up to pick from.
        if (press.current.dragged || press.current.wasOpen) setExpanded(false)
      },
      onPanResponderTerminate: () => {
        end()
        setExpanded(false)
      },
    })
  ).current

  function moveTo(y: number, animated: boolean) {
    const { items: list, height: railHeight, onJump: jump } = latest.current
    if (list.length === 0 || railHeight <= 0) return
    const index = Math.max(0, Math.min(list.length - 1, Math.floor((y / railHeight) * list.length)))
    if (index === activeRef.current) return
    if (activeRef.current != null) press.current.dragged = true
    activeRef.current = index
    setActive(index)
    selectionTick()
    // Nothing under this one: the next that has something, or the last one past the end.
    const target = list.slice(index).find((item) => !item.empty) ?? list.slice(0, index).findLast((item) => !item.empty)
    if (target) jump(target.key, animated)
  }

  function end() {
    activeRef.current = null
    setActive(null)
  }

  // One place to jump to is no use.
  if (items.filter((item) => !item.empty).length < 2) return null

  // The finger's entry while dragging, else where the list is.
  const scrolledIndex = scrolledTo == null ? -1 : items.findIndex((item) => item.key === scrolledTo)
  const highlighted = active ?? scrolledIndex
  // With only some labels drawn, the nearest one above stands for it.
  const highlightedLabel = highlighted < 0 ? -1 : highlighted - (highlighted % every)

  // Expanded, every entry is drawn, so each gets exactly its share of the rail.
  const rowHeight = height / items.length
  const labelSize = Math.max(8, Math.min(11, (showNames ? rowHeight : itemHeight) - 5))

  const groups = groupEventTitles(items.map((item) => item.dragLabel ?? ""))

  const activeItem = active != null ? items[active] : undefined
  return (
    <View
      pointerEvents="box-none"
      onLayout={(e) => setSpace(e.nativeEvent.layout.height)}
      style={[styles.area, { bottom: tabBarPad, top: insets.top + 56 }]}
    >
      {space > 0 && showNames ? (
        <Pressable accessible={false} onPressIn={() => setExpanded(false)} style={StyleSheet.absoluteFill} />
      ) : null}
      {space > 0 ? (
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          style={[styles.rail, showNames && styles.railExpanded, { height }]}
          {...responder.panHandlers}
        >
          {showNames ? (
            <Animated.View
              pointerEvents="none"
              style={{
                opacity: slide,
                transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [EXPAND_SLIDE, 0] }) }],
              }}
            >
              <View style={styles.card} />
              {groups.map((group) => {
                const size = group.genders.length
                const current = highlighted >= group.start && highlighted < group.start + size
                return (
                  <View
                    key={items[group.start].key}
                    style={[styles.nameGroup, { height: rowHeight * size }, current && styles.nameGroupActive]}
                  >
                    {group.start > 0 ? <View style={styles.divider} /> : null}
                    <Text
                      allowFontScaling={false}
                      numberOfLines={1}
                      style={[
                        styles.name,
                        { fontSize: Math.max(8, Math.min(15, rowHeight * size - 3)) },
                        current && styles.nameActive,
                      ]}
                    >
                      {group.event}
                    </Text>
                    <View>
                      {group.genders.map((gender, offset) => (
                        <Text
                          key={offset}
                          allowFontScaling={false}
                          style={[
                            styles.gender,
                            { fontSize: labelSize, height: rowHeight, lineHeight: rowHeight },
                            group.start + offset === highlighted && styles.nameActive,
                          ]}
                        >
                          {gender}
                        </Text>
                      ))}
                    </View>
                  </View>
                )
              })}
            </Animated.View>
          ) : null}
          {/* Not touch targets themselves, so a touch's position is relative to the rail. */}
          <View pointerEvents="none" style={styles.labels}>
            {items.map((item, index) =>
              showNames || index % every === 0 ? (
                <Text
                  key={item.key}
                  allowFontScaling={false}
                  numberOfLines={1}
                  style={[
                    styles.label,
                    { fontSize: labelSize },
                    showNames && { lineHeight: rowHeight },
                    index === (showNames ? highlighted : highlightedLabel) && styles.labelActive,
                  ]}
                >
                  {item.label}
                </Text>
              ) : null
            )}
          </View>
          {activeItem && active != null && !showNames ? (
            <View
              pointerEvents="none"
              style={[styles.bubble, { top: ((active + 0.5) / items.length) * height - BUBBLE_HEIGHT / 2 }]}
            >
              <Text numberOfLines={1} style={styles.bubbleLetter}>
                {activeItem.label}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  )
}

const BUBBLE_HEIGHT = 44

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    area: { alignItems: "flex-end", justifyContent: "center", left: 0, position: "absolute", right: 0 },
    rail: { alignItems: "flex-end", width: TOUCH_WIDTH },
    railExpanded: { width: "auto" },
    labels: { bottom: 0, justifyContent: "space-around", position: "absolute", right: 0, top: 0, width: RAIL_WIDTH },
    label: { color: c.textSecondary, fontVariant: ["tabular-nums"], fontWeight: "600", textAlign: "center" },
    labelActive: { color: c.accent, fontWeight: "800" },
    bubble: {
      alignItems: "center",
      backgroundColor: c.bgElevated,
      borderColor: c.primary,
      borderRadius: BUBBLE_HEIGHT / 2,
      borderWidth: 1,
      height: BUBBLE_HEIGHT,
      justifyContent: "center",
      maxWidth: 260,
      minWidth: BUBBLE_HEIGHT,
      paddingHorizontal: spacing.sm,
      position: "absolute",
      right: TOUCH_WIDTH + spacing.xs,
    },
    bubbleLetter: { color: c.accent, fontSize: 20, fontWeight: "700" },
    card: {
      backgroundColor: c.bgDrawer,
      borderBottomLeftRadius: radii.lg,
      borderColor: withAlpha(c.textQuaternary, 0.6),
      borderRightWidth: 0,
      borderTopLeftRadius: radii.lg,
      borderWidth: 1,
      bottom: -spacing.xxs,
      left: -spacing.xxs,
      position: "absolute",
      right: 0,
      top: -spacing.xxs,
    },
    nameGroup: {
      alignItems: "center",
      borderBottomLeftRadius: radii.sm,
      borderTopLeftRadius: radii.sm,
      flexDirection: "row",
      gap: spacing.sm,
      justifyContent: "space-between",
      paddingLeft: spacing.xs,
      paddingRight: RAIL_WIDTH + spacing.xxs,
    },
    nameGroupActive: { backgroundColor: c.primaryBg },
    divider: {
      backgroundColor: c.border,
      height: StyleSheet.hairlineWidth,
      left: 1 - spacing.xxs,
      position: "absolute",
      right: 0,
      top: 0,
    },
    name: { color: c.text, fontWeight: "500" },
    gender: { color: c.textSecondary, fontWeight: "500", textAlign: "right" },
    nameActive: { color: c.accent },
  })
}
