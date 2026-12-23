import { useRef } from "react"
import type { ScrollViewInstance, ViewInstance } from "react-native"
import { spacing } from "@swimbuzz/tokens"

/** A scroll view's floating header: `top` is how far content starts below the screen's top, `rest` the offset at the very top. */
export type ScrollInset = { top: number; rest: number }

type Scroller = Pick<ScrollViewInstance, "scrollTo"> | null | undefined

/** The scroll view's content view, which offsets are measured against (getInnerViewRef is on ScrollView at runtime, though missing from its typings). */
function contentView(scroll: Scroller) {
  return (
    scroll as unknown as { getInnerViewRef?: () => Parameters<ViewInstance["measureLayout"]>[0] | null } | null
  )?.getInnerViewRef?.()
}

/** Scrolls so `target` starts just below the floating header, wherever it sits in the content. */
export function scrollToView(
  scroll: Scroller,
  target: ViewInstance | null | undefined,
  inset: ScrollInset,
  animated: boolean
) {
  const content = contentView(scroll)
  if (!scroll || !target || content == null) return
  target.measureLayout(content, (_x, y) =>
    scroll.scrollTo({ y: Math.max(inset.rest, y - inset.top - spacing.sm), animated })
  )
}

/** How long measured places are trusted while scrolling, before a filter or late image may have moved them. */
const REMEASURE_MS = 800

/**
 * Tells which of several marked views the page is scrolled to (the last one at or above the floating
 * header's bottom). Call the result on every scroll with the content offset.
 */
export function useScrolledTo({
  scrollRef,
  top,
  targets,
  onChange,
}: {
  scrollRef: { current: Scroller } | undefined
  /** The floating header's bottom, from the screen's top. */
  top: number
  targets: () => Iterable<readonly [key: string, view: ViewInstance | undefined]>
  onChange: (key: string | null) => void
}) {
  const latest = useRef({ top, targets, onChange })
  latest.current = { top, targets, onChange }
  const places = useRef(new Map<string, number>())
  const measuredAt = useRef(0)

  return useRef((offset: number) => {
    const now = Date.now()
    const content = contentView(scrollRef?.current)
    if (content != null && now - measuredAt.current > REMEASURE_MS) {
      measuredAt.current = now
      const next = new Map<string, number>()
      places.current = next
      for (const [key, view] of latest.current.targets()) view?.measureLayout(content, (_x, y) => next.set(key, y))
    }
    // A jump leaves its target a small gap below the header, so that much still counts as there.
    const line = offset + latest.current.top + spacing.sm + 2
    let found: string | null = null
    let foundAt = Number.NEGATIVE_INFINITY
    for (const [key, y] of places.current) {
      if (y <= line && y > foundAt) {
        found = key
        foundAt = y
      }
    }
    latest.current.onChange(found)
  }).current
}
