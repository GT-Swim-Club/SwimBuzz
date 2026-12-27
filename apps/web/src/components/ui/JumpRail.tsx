"use client"

import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { groupEventTitles } from "@swimbuzz/shared"
import { useEscapeToClose } from "@/lib/use-escape-to-close"
import { getPageScrollArea } from "@/lib/page-scroll"

/** One rail entry: a letter ("B") or an event number ("12"), and the element it scrolls to. */
export type JumpRailItem = {
  key: string
  label: string
  /** Spoken name when the label alone is too terse, e.g. "Event 12, Women 200 Free". */
  ariaLabel?: string
  /**
   * The entry's name, e.g. "Women 200 Free", which expands out beside its label while the rail is
   * hovered or pressed.
   */
  hoverLabel?: string
  /** The `id` to scroll to, or none when nothing is listed under this entry. */
  targetId?: string
}

export const JUMP_RAIL_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("")

/** Full-size entry height (11px text on a 16px line plus 1px above and below), as on the roster. */
const ITEM_MAX_PX = 18
/** Smallest entry height when shrinking to fit; past this the rail runs off the bottom. */
const ITEM_MIN_PX = 11
/** Smallest gap kept above and below the rail when it's as tall as the window allows. */
const EDGE_GAP_PX = 8
/** Gap above plus gap below. */
const WINDOW_GAP_PX = EDGE_GAP_PX * 2
/** The nav's vertical padding (py-1). */
const NAV_PADDING_PX = 8
/** Wait before hovering expands the rail, so a mouse just crossing it doesn't flash the names. */
const HOVER_OPEN_MS = 120
/** Wait before it collapses once the mouse leaves, so slipping off for a moment is forgiven. */
const HOVER_CLOSE_MS = 200
/** How long the rail takes to slide into view when it expands, and back. */
const SLIDE_MS = 200
/** Room above the list's top for the expanded rail to move up into. */
const LIFT_PX = 1000
/** Slack when deciding a section has reached the top of the page area (its scroll margin). */
const CURRENT_TOLERANCE_PX = 4

/** How far a press moves before it's a drag, so a tap that wobbles picks one entry. */
const DRAG_PX = 3

/** The entry at a pointer's height, clamped to the first/last above or below the rail. */
function railIndexAt(nav: HTMLElement | null, clientY: number): number | null {
  const buttons = nav?.querySelectorAll<HTMLElement>("[data-rail-entry]")
  if (!buttons?.length) return null
  for (let i = 0; i < buttons.length; i++) {
    if (clientY < buttons[i].getBoundingClientRect().bottom) return i
  }
  return buttons.length - 1
}

/**
 * Sticky jump list down the side of a list. Every entry is clickable; one with nothing listed
 * under it jumps to the next that has something (or the last one, past the end). Pressing and
 * dragging along the rail scrubs through the entries, jumping as the pointer crosses each one
 * (like the iOS contacts index). The rail sticks vertically centered in the page area; when the
 * entries don't fit the window, they shrink to fit.
 *
 * When the entries have names (`hoverLabel`), hovering or pressing the rail expands it to the left
 * into a card with every name beside its label, all of it clickable and draggable like the rail. A
 * women's and men's event side by side share one name across their two rows, and one number when
 * it's the same event scored by gender (which takes a single row until the rail expands).
 * With a mouse it stays expanded while the pointer is on it; by touch, a drag collapses it on
 * release and a tap leaves it expanded to pick from.
 *
 * Wrap the list and the rail in `JUMP_RAIL_LAYOUT_CLASS`: the rail sits just right of the list, out
 * in the page's right margin, and where that margin is too narrow (phones) the list narrows only by
 * what the margin can't hold (the jump-rail-layout utility in globals.css). Targets are scrolled to
 * their `scroll-margin-top` below the top of the page area.
 */
export default function JumpRail({ label, items }: { label: string; items: JumpRailItem[] }) {
  const navRef = useRef<HTMLElement>(null)
  // Entry under the pointer while pressing/dragging (highlighted), or null.
  const [scrubIndex, setScrubIndex] = useState<number | null>(null)
  const scrubIndexRef = useRef<number | null>(null)
  // Entry under a mouse that's over the rail without pressing, or null.
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)
  const hoverYRef = useRef(0)
  // The pending hover expand or collapse.
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // An entry's height, collapsed and expanded.
  const [fitPx, setFitPx] = useState({ closed: ITEM_MAX_PX, open: ITEM_MAX_PX })
  // Sticky offset that centers the rail in the page area once scrolled into place.
  const [stickyTopPx, setStickyTopPx] = useState(EDGE_GAP_PX)

  // Expanded to show every entry's name, by hovering or pressing.
  const [expanded, setExpanded] = useState(false)
  // For the press under way: whether the rail was already expanded, and whether it became a drag.
  const pressRef = useRef({ wasOpen: false, dragged: false, y: 0 })
  const showNames = expanded && items.some((item) => item.hoverLabel)
  const itemPx = showNames ? fitPx.open : fitPx.closed

  const groups = groupEventTitles(items.map((item) => item.hoverLabel ?? "")).map((group) => {
    const { label } = items[group.start]
    const size = group.genders.length
    return { ...group, sharedLabel: size > 1 && items[group.start + size - 1].label === label ? label : null }
  })

  // The entry the rail is opened from, and its middle in the window: it stays put as the rows spread out.
  const anchorRef = useRef<{ row: HTMLElement; middle: number } | null>(null)
  const middleOf = (row: HTMLElement) => {
    const rect = row.getBoundingClientRect()
    return rect.top + rect.height / 2
  }
  const expandAt = (clientY: number) => {
    const index = railIndexAt(navRef.current, clientY)
    const entry = index == null ? null : navRef.current?.querySelectorAll<HTMLElement>("[data-rail-entry]")[index]
    const row = entry?.closest<HTMLElement>("[data-rail-row]")
    anchorRef.current = row ? { row, middle: middleOf(row) } : null
    setExpanded(true)
  }

  // Where the rail is held while expanded, as sticky offsets that keep it exactly in place however
  // the page scrolls. That's where it was when it opened, moved up if it ran off the bottom (near
  // the top of the page, before it has centered).
  const [pin, setPin] = useState<{ top: number; bottom: number } | null>(null)
  const railRef = useRef<HTMLDivElement>(null)
  /** The nav's top in the window before it was pinned or let go, to slide from. */
  const slideFromRef = useRef<number | null>(null)
  useLayoutEffect(() => {
    const area = getPageScrollArea()
    const nav = navRef.current
    if (!showNames || !area || !nav) return
    const rect = nav.getBoundingClientRect()
    const lowest = area.height - EDGE_GAP_PX - rect.height
    const anchor = anchorRef.current
    const from = rect.top + (anchor ? anchor.middle - middleOf(anchor.row) : 0)
    const top = Math.max(EDGE_GAP_PX, Math.min(from - area.top, lowest))
    slideFromRef.current = from
    setPin({ top: top + area.stickyOffset, bottom: area.height - top - rect.height })
    // Only a new width counts: Safari's toolbar condensing changes the height mid-scroll.
    const openWidth = window.innerWidth
    const collapse = () => {
      if (!area.documentScrolls || window.innerWidth !== openWidth) setExpanded(false)
    }
    window.addEventListener("resize", collapse)
    return () => {
      window.removeEventListener("resize", collapse)
      setPin(null)
    }
  }, [showNames])
  useLayoutEffect(() => {
    const top = navRef.current?.getBoundingClientRect().top
    const from = slideFromRef.current
    slideFromRef.current = pin && top != null ? top : null
    if (top == null || from == null || Math.abs(from - top) < 1) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const slide = railRef.current?.animate(
      [{ transform: `translateY(${from - top}px)` }, { transform: "translateY(0)" }],
      { duration: SLIDE_MS, easing: "ease-out" }
    )
    // Sliding puts a different entry under a mouse that hasn't moved.
    if (slide) slide.onfinish = () => setHoverIndex((index) => (index == null ? null : railIndexAt(navRef.current, hoverYRef.current)))
  }, [pin])

  useEscapeToClose(showNames, () => setExpanded(false))
  useEffect(() => {
    if (!showNames) return
    const closeOutside = (e: PointerEvent) => {
      if (!navRef.current?.contains(e.target as Node)) setExpanded(false)
    }
    document.addEventListener("pointerdown", closeOutside)
    return () => document.removeEventListener("pointerdown", closeOutside)
  }, [showNames])

  useEffect(() => () => clearTimeout(hoverTimerRef.current ?? undefined), [])

  // The entry whose section is at the top of the page area (highlighted), or null.
  const [currentIndex, setCurrentIndex] = useState<number | null>(null)
  // An entry jumped to from the rail stays current until the reader scrolls on their own — a
  // section near the end can't scroll to the top, so reading positions alone would miss it.
  const jumpedIndexRef = useRef<number | null>(null)
  const refreshCurrentRef = useRef<() => void>(() => {})
  const itemsRef = useRef(items)
  useLayoutEffect(() => {
    itemsRef.current = items
  })
  const itemsKey = items.map((item) => `${item.key}:${item.targetId ?? ""}`).join("|")

  useEffect(() => {
    const scroller = document.getElementById("page-scroll")
    if (!scroller) return
    let frame = 0
    const update = () => {
      frame = 0
      if (jumpedIndexRef.current != null) {
        setCurrentIndex(jumpedIndexRef.current)
        return
      }
      const area = getPageScrollArea()
      if (!area) return
      const areaBottom = area.top + area.height
      // Scrolled to the end, the last sections can't reach the top — the last one in view counts.
      const atEnd = area.scroller.scrollTop + area.stickyOffset + area.height >= area.scroller.scrollHeight - 2
      let first: number | null = null
      let current: number | null = null
      itemsRef.current.forEach((item, index) => {
        const el = item.targetId ? document.getElementById(item.targetId) : null
        if (!el) return
        first ??= index
        const top = el.getBoundingClientRect().top
        const margin = parseFloat(getComputedStyle(el).scrollMarginTop) || 0
        if (top - area.top <= margin + CURRENT_TOLERANCE_PX || (atEnd && top < areaBottom)) current = index
      })
      // Above the first section, the first entry counts as current.
      setCurrentIndex(current ?? first)
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    refreshCurrentRef.current = schedule
    // Scrolling by wheel, touch or keys is the reader's own; the rail's jumps use none of these.
    const release = () => {
      if (jumpedIndexRef.current == null) return
      jumpedIndexRef.current = null
      schedule()
    }
    schedule()
    // Captured at the window, to hear whichever of the document and the page area scrolls.
    window.addEventListener("scroll", schedule, { passive: true, capture: true })
    scroller.addEventListener("wheel", release, { passive: true })
    scroller.addEventListener("touchmove", release, { passive: true })
    window.addEventListener("keydown", release)
    window.addEventListener("resize", schedule)
    return () => {
      cancelAnimationFrame(frame)
      refreshCurrentRef.current = () => {}
      window.removeEventListener("scroll", schedule, true)
      scroller.removeEventListener("wheel", release)
      scroller.removeEventListener("touchmove", release)
      window.removeEventListener("keydown", release)
      window.removeEventListener("resize", schedule)
    }
  }, [itemsKey])

  const openCount = items.length
  const closedCount = groups.reduce((sum, group) => sum + (group.sharedLabel ? 1 : group.genders.length), 0)
  useLayoutEffect(() => {
    const scroller = document.getElementById("page-scroll")
    const fit = () => {
      const area = getPageScrollArea()
      const height = area?.height ?? window.innerHeight
      const fitting = (count: number) => {
        const fits = (height - WINDOW_GAP_PX - NAV_PADDING_PX) / Math.max(1, count)
        return Math.max(ITEM_MIN_PX, Math.min(ITEM_MAX_PX, Math.floor(fits)))
      }
      const closed = fitting(closedCount)
      setFitPx({ closed, open: fitting(openCount) })
      const railPx = closed * closedCount + NAV_PADDING_PX
      setStickyTopPx((area?.stickyOffset ?? 0) + Math.max(EDGE_GAP_PX, Math.floor((height - railPx) / 2)))
    }
    fit()
    const observer = scroller ? new ResizeObserver(fit) : null
    if (scroller) observer?.observe(scroller)
    window.addEventListener("resize", fit)
    return () => {
      observer?.disconnect()
      window.removeEventListener("resize", fit)
    }
  }, [closedCount, openCount])

  if (!items.some((item) => item.targetId)) return null

  const jumpTo = (index: number, behavior: ScrollBehavior = "smooth") => {
    const target =
      items.slice(index).find((item) => item.targetId) ?? items.slice(0, index).findLast((item) => item.targetId)
    const el = target?.targetId ? document.getElementById(target.targetId) : null
    const area = getPageScrollArea()
    if (!el || !area || !target) return
    jumpedIndexRef.current = items.indexOf(target)
    refreshCurrentRef.current()
    // Scroll only the page area: scrollIntoView would also scroll the body/html
    // when a late entry can't reach the top, pushing the nav off screen.
    const margin = parseFloat(getComputedStyle(el).scrollMarginTop) || 0
    const top = el.getBoundingClientRect().top - area.top + area.scroller.scrollTop - margin
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    area.scroller.scrollTo({ top, behavior: reduceMotion ? "auto" : behavior })
  }

  const scrubTo = (clientY: number, behavior: ScrollBehavior) => {
    let index = railIndexAt(navRef.current, clientY)
    // Collapsed, a shared number stands for the first of its entries.
    if (!showNames) index = groups.findLast((g) => g.sharedLabel && index != null && index >= g.start && index < g.start + g.genders.length)?.start ?? index
    if (index == null || index === scrubIndexRef.current) return
    if (scrubIndexRef.current != null) pressRef.current.dragged = true
    scrubIndexRef.current = index
    setScrubIndex(index)
    jumpTo(index, behavior)
  }

  const endScrub = () => {
    scrubIndexRef.current = null
    setScrubIndex(null)
  }

  // 11px text at full size, down to 9px as the entries shrink.
  const fontPx = Math.max(9, Math.min(11, itemPx - 7))

  /** Expands or collapses after a moment, replacing any change still pending. */
  const setExpandedSoon = (next: boolean) => {
    clearTimeout(hoverTimerRef.current ?? undefined)
    hoverTimerRef.current = setTimeout(
      () => (next ? expandAt(hoverYRef.current) : setExpanded(false)),
      next ? HOVER_OPEN_MS : HOVER_CLOSE_MS
    )
  }

  // Names grow to about the longest one's width, so the rail expands at an even pace.
  const nameWidth = `${Math.max(0, ...groups.map((group) => group.event.length)) + 3}ch`
  const activeIndex = scrubIndex ?? currentIndex
  const hoveredIndex = scrubIndex == null ? hoverIndex : null
  const expandClass = `overflow-hidden whitespace-nowrap transition-[max-width,opacity] duration-200 ease-out motion-reduce:transition-none ${
    showNames ? "opacity-100" : "opacity-0"
  }`

  return (
    // The slot spans the list's height so the nav inside can stick while scrolling, and sits in
    // the page's right margin (see the jump-rail-slot utility in globals.css). The nav is held to
    // its right edge, so expanding grows it leftward over the list and the labels stay put.
    // It reaches LIFT_PX above the list, held open by a spacer, so an expanded rail can sit higher.
    <div className="jump-rail-slot pointer-events-none flex flex-col items-end" style={{ top: -LIFT_PX }}>
      <div className="shrink-0" style={{ height: LIFT_PX }} />
      <nav
        ref={navRef}
        aria-label={label}
        // Sticks vertically centered in the page area (stickyTopPx) while the list scrolls past.
        style={pin ?? { top: stickyTopPx }}
        // touch-none so a finger drag scrubs the entries instead of scrolling the page.
        className={`pointer-events-auto sticky w-max touch-none select-none ${showNames ? "z-30" : ""}`}
        onPointerDown={(e) => {
          if (e.button !== 0) return
          // Keep receiving moves when the pointer drifts off the rail mid-drag.
          e.currentTarget.setPointerCapture(e.pointerId)
          pressRef.current = { wasOpen: showNames, dragged: false, y: e.clientY }
          if (!showNames) expandAt(e.clientY)
          scrubTo(e.clientY, "smooth")
        }}
        onPointerMove={(e) => {
          // Jump instantly while dragging so the list keeps up with the pointer.
          if (scrubIndexRef.current != null) {
            const { dragged, y } = pressRef.current
            if (dragged || Math.abs(e.clientY - y) > DRAG_PX) scrubTo(e.clientY, "auto")
          } else if (e.pointerType === "mouse") {
            hoverYRef.current = e.clientY
            setHoverIndex(railIndexAt(navRef.current, e.clientY))
          }
        }}
        onPointerEnter={(e) => {
          if (e.pointerType !== "mouse") return
          hoverYRef.current = e.clientY
          // Already open (back from a slip off the edge): just stay that way.
          if (showNames) clearTimeout(hoverTimerRef.current ?? undefined)
          else setExpandedSoon(true)
        }}
        onPointerLeave={(e) => {
          setHoverIndex(null)
          if (e.pointerType === "mouse") setExpandedSoon(false)
        }}
        onPointerUp={(e) => {
          if (scrubIndexRef.current == null) return
          endScrub()
          if (e.pointerType === "mouse") {
            hoverYRef.current = e.clientY
            setHoverIndex(railIndexAt(navRef.current, e.clientY))
          }
          // A mouse collapses it by leaving. By touch, a drag has arrived where it was going, and a
          // first tap leaves the names up to pick from.
          if (e.pointerType !== "mouse" && (pressRef.current.dragged || pressRef.current.wasOpen)) setExpanded(false)
        }}
        onPointerCancel={() => {
          endScrub()
          setExpanded(false)
        }}
        onLostPointerCapture={endScrub}
      >
        <div
          ref={railRef}
          className="relative flex flex-col py-1"
        >
          {/* The card the rail turns into. */}
          <div
            aria-hidden
            className={`pointer-events-none absolute -inset-x-1 inset-y-0 rounded-xl border border-foreground-quaternary/60 border-r-border bg-background-drawer shadow-[0_8px_24px_rgba(0,0,0,0.12)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.4)] transition-opacity duration-200 motion-reduce:transition-none ${
              showNames ? "opacity-100" : "opacity-0"
            }`}
          />
          {groups.map((group) => {
            const has = (index: number | null) =>
              index != null && index >= group.start && index < group.start + group.genders.length
            const { sharedLabel } = group
            const rowPx = sharedLabel && !showNames ? itemPx : itemPx * group.genders.length
            const entryPx = rowPx / group.genders.length
            return (
              <div
                key={items[group.start].key}
                data-rail-row
                className={`group/rail relative flex cursor-pointer justify-end rounded transition-colors ${
                  !showNames
                    ? sharedLabel && scrubIndex == null && has(currentIndex)
                      ? "bg-primary-bg"
                      : ""
                    : has(activeIndex)
                      ? "bg-primary-bg"
                      : has(hoveredIndex)
                        ? "bg-background-hover-strong dark:bg-background-elevated"
                        : ""
                }`}
              >
                {group.start > 0 ? (
                  <span
                    aria-hidden
                    className={`absolute -inset-x-[3px] top-0 h-px bg-border transition-opacity duration-200 motion-reduce:transition-none ${
                      showNames ? "opacity-100" : "opacity-0"
                    }`}
                  />
                ) : null}
                {group.event ? (
                  <span
                    aria-hidden
                    style={{
                      maxWidth: showNames ? nameWidth : 0,
                      fontSize: Math.max(9, Math.min(13, rowPx - 3)),
                      lineHeight: `${rowPx}px`,
                    }}
                    className={`grow text-left font-medium ${expandClass} ${
                      has(activeIndex) ? "text-accent" : "text-foreground"
                    }`}
                  >
                    <span className="px-2">{group.event}</span>
                  </span>
                ) : null}
                <div className="flex shrink-0 flex-col">
                  {group.genders.map((gender, offset) => {
                    const index = group.start + offset
                    const item = items[index]
                    return (
                      <button
                        key={item.key}
                        type="button"
                        data-rail-entry
                        aria-label={item.ariaLabel}
                        aria-current={currentIndex === index ? "location" : undefined}
                        // Pointer presses are handled by the rail's scrub above; this covers the keyboard.
                        onClick={(e) => {
                          if (e.detail === 0) jumpTo(index)
                        }}
                        style={{ height: entryPx, fontSize: fontPx, lineHeight: `${entryPx}px` }}
                        className={`flex w-full cursor-pointer justify-end rounded font-semibold tabular-nums transition-colors ${
                          showNames
                            ? activeIndex === index
                              ? "text-accent"
                              : hoveredIndex === index
                                ? "text-foreground"
                                : "text-foreground-secondary"
                            : scrubIndex === index
                              ? "text-primary"
                              : currentIndex === index
                                ? `text-accent ${sharedLabel ? "" : "bg-primary-bg"}`
                                : "text-foreground-secondary hover:text-primary"
                        }`}
                      >
                        {gender ? (
                          <span
                            aria-hidden
                            style={{ maxWidth: showNames ? "8ch" : 0 }}
                            className={`text-right font-medium ${expandClass}`}
                          >
                            <span className="pr-1.5">{gender}</span>
                          </span>
                        ) : null}
                        <span className="w-(--jump-rail-width) shrink-0 text-center">{sharedLabel ? null : item.label}</span>
                      </button>
                    )
                  })}
                </div>
                {sharedLabel ? (
                  <span
                    aria-hidden
                    style={{ fontSize: fontPx }}
                    className={`pointer-events-none absolute inset-y-0 right-0 flex w-(--jump-rail-width) items-center justify-center font-semibold tabular-nums transition-colors ${
                      has(activeIndex)
                        ? "text-accent"
                        : showNames && has(hoveredIndex)
                          ? "text-foreground"
                          : `text-foreground-secondary ${showNames ? "" : "group-hover/rail:text-primary"}`
                    }`}
                  >
                    {sharedLabel}
                  </span>
                ) : null}
              </div>
            )
          })}
        </div>
      </nav>
    </div>
  )
}

/** The box around a list and its JumpRail (see JumpRail); the jump-rail-layout utility in globals.css. */
export const JUMP_RAIL_LAYOUT_CLASS = "jump-rail-layout"
