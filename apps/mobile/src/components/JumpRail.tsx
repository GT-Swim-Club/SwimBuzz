import { useMemo, useRef, useState, useSyncExternalStore } from "react"
import { PanResponder, StyleSheet, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { usePalette } from "@swimbuzz/ui"
import { selectionTick } from "../lib/haptics"
import { useTabBarScrollPadding } from "../lib/tab-bar"

/** One rail entry: a letter ("B") or an event number ("12"). */
export type JumpRailItem = {
  key: string
  label: string
  /** Shown beside the finger instead of the label, e.g. the event name "Women 200 Free". */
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

/**
 * The web's jump rail: letters (or event numbers) down the right edge of a long list. Tap one, or
 * press and drag along them, and the list jumps as the finger crosses each, with a bubble naming
 * where it is. Render it over the scroll view, as a sibling. When there are too many to fit, only
 * some labels are drawn, but a drag still stops at every one.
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
  const scrolledTo = useSyncExternalStore(position.subscribe, position.get)

  const itemHeight = Math.max(ITEM_MIN, Math.min(ITEM_MAX, space / Math.max(1, items.length)))
  const height = Math.min(space, itemHeight * items.length)
  // Draw every nth label once they no longer fit at the smallest size.
  const every = Math.max(1, Math.ceil((items.length * ITEM_MIN) / Math.max(1, height)))

  const latest = useRef({ items, height, onJump })
  latest.current = { items, height, onJump }
  const activeRef = useRef<number | null>(null)
  const startY = useRef(0)

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        startY.current = e.nativeEvent.locationY
        moveTo(startY.current, true)
      },
      onPanResponderMove: (_, g) => moveTo(startY.current + g.dy, false),
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    })
  ).current

  function moveTo(y: number, animated: boolean) {
    const { items: list, height: railHeight, onJump: jump } = latest.current
    if (list.length === 0 || railHeight <= 0) return
    const index = Math.max(0, Math.min(list.length - 1, Math.floor((y / railHeight) * list.length)))
    if (index === activeRef.current) return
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

  const activeItem = active != null ? items[active] : undefined
  return (
    <View
      pointerEvents="box-none"
      onLayout={(e) => setSpace(e.nativeEvent.layout.height)}
      style={[styles.area, { bottom: tabBarPad, top: insets.top + 56 }]}
    >
      {space > 0 ? (
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          style={[styles.rail, { height }]}
          {...responder.panHandlers}
        >
          {/* Not touch targets themselves, so a touch's position is relative to the rail. */}
          <View pointerEvents="none" style={styles.labels}>
            {items.map((item, index) =>
              index % every === 0 ? (
                <Text
                  key={item.key}
                  allowFontScaling={false}
                  numberOfLines={1}
                  style={[
                    styles.label,
                    { fontSize: Math.max(8, Math.min(11, itemHeight - 5)) },
                    index === highlightedLabel && styles.labelActive,
                  ]}
                >
                  {item.label}
                </Text>
              ) : null
            )}
          </View>
          {activeItem && active != null ? (
            <View
              pointerEvents="none"
              style={[styles.bubble, { top: ((active + 0.5) / items.length) * height - BUBBLE_HEIGHT / 2 }]}
            >
              <Text numberOfLines={1} style={activeItem.dragLabel ? styles.bubbleName : styles.bubbleLetter}>
                {activeItem.dragLabel ?? activeItem.label}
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
    labels: { height: "100%", justifyContent: "space-around", width: RAIL_WIDTH },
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
    bubbleName: { color: c.text, fontSize: 15, fontWeight: "600" },
  })
}
