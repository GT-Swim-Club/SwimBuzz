"use client"

import {
  Children,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"

/**
 * A toggle's selected option: the soft gold wash with a faint gold ring and gold text, as on the
 * athlete page's course switch and the staff/athlete view switch — not a solid gold fill.
 */
export const segmentedActiveFillClass =
  "bg-primary-bg shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--brand-color-primary)_25%,transparent)]"
export const segmentedActiveClass = `${segmentedActiveFillClass} text-accent`

/** An option's own control inside its segment. */
const CONTROL_SELECTOR = "a, button, [role='tab'], [role='radio']"

export function SegmentedToggle({
  selectedIndex,
  children,
  className = "",
  fullWidth = false,
}: {
  selectedIndex: number
  children: ReactNode
  className?: string
  fullWidth?: boolean
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  /** The option a press started on, until it's released or turns into a scroll. */
  const pressedRef = useRef<number | null>(null)
  const items = Children.toArray(children)
  const [visualIndex, setVisualIndex] = useState(selectedIndex)
  const [pill, setPill] = useState({ x: 0, y: 0, width: 0, height: 0, ready: false })
  const [animate, setAnimate] = useState(false)

  // A new selection from outside moves the pill (during render, so it never paints the old spot).
  const [syncedIndex, setSyncedIndex] = useState(selectedIndex)
  if (selectedIndex !== syncedIndex) {
    setSyncedIndex(selectedIndex)
    setVisualIndex(selectedIndex)
  }

  useLayoutEffect(() => {
    const track = trackRef.current
    if (!track) return

    function measure() {
      const node = trackRef.current
      if (!node) return
      const slots = [...node.querySelectorAll<HTMLElement>(":scope > [data-segment]")]
      const slot = slots[visualIndex]
      if (!slot) return
      const control =
        slot.querySelector<HTMLElement>(CONTROL_SELECTOR) ??
        slot
      const trackBox = node.getBoundingClientRect()
      const slotBox = control.getBoundingClientRect()
      setPill({
        x: slotBox.left - trackBox.left - node.clientLeft,
        y: slotBox.top - trackBox.top - node.clientTop,
        width: slotBox.width,
        height: slotBox.height,
        ready: true,
      })
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(track)
    for (const slot of track.querySelectorAll(":scope > [data-segment]")) {
      observer.observe(slot)
    }
    return () => observer.disconnect()
  }, [visualIndex, items.length])

  return (
    <div
      ref={trackRef}
      className={
        (fullWidth ? "flex w-full " : "inline-flex ") +
        // A slim gap between the track and the selected option, as on the athlete page's course switch.
        "relative p-0.5 " +
        className
      }
    >
      <div
        aria-hidden
        className={
          `pointer-events-none absolute left-0 top-0 rounded-md ${segmentedActiveFillClass} motion-reduce:transition-none` +
          (animate
            ? " transition-[transform,width,height] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
            : "")
        }
        style={{
          width: pill.width,
          height: pill.height,
          transform: `translate3d(${pill.x}px,${pill.y}px,0)`,
          opacity: pill.ready ? 1 : 0,
        }}
      />
      {items.map((child, index) => (
        <div
          key={index}
          data-segment
          // Whether the pill sits on this option, which the option classes below color from. It
          // flips on pointer-down with the pill, so a slow re-render after the click (list → gallery)
          // doesn't leave the pill on one option and the gold text on the other.
          data-on={index === visualIndex ? "true" : "false"}
          className={
            fullWidth
              ? "group/segment relative z-10 flex min-w-0 flex-1 items-center justify-center"
              : "group/segment relative z-10 flex items-center justify-center"
          }
          onPointerDown={() => {
            setAnimate(true)
            setVisualIndex(index)
            pressedRef.current = index
          }}
          // The press became a scroll, so nothing is picked: the pill goes back.
          onPointerCancel={() => {
            pressedRef.current = null
            setVisualIndex(selectedIndex)
          }}
          // Safari drops the clicks of quick taps, leaving the pill moved and nothing picked, so a
          // tap clicks its option as the finger lifts, in place of the browser's own click.
          onTouchEnd={(e) => {
            if (pressedRef.current !== index || !e.cancelable) return
            pressedRef.current = null
            e.preventDefault()
            const { clientX, clientY } = e.changedTouches[0]
            const box = e.currentTarget.getBoundingClientRect()
            const inside =
              clientX >= box.left && clientX <= box.right && clientY >= box.top && clientY <= box.bottom
            if (inside) e.currentTarget.querySelector<HTMLElement>(CONTROL_SELECTOR)?.click()
            else setVisualIndex(selectedIndex)
          }}
        >
          {child}
        </div>
      ))}
    </div>
  )
}

/**
 * An option's text color follows the pill (its segment's `data-on`), not the caller's selected
 * state, so it turns gold the moment the pill starts moving rather than once the choice has rendered.
 */
const segmentedOptionColorClass =
  "transition-colors duration-200 text-foreground-secondary group-data-[on=true]/segment:text-accent group-data-[on=false]/segment:hover:text-foreground"

// py-2 makes a text toggle 36px tall (its track adds 2px a side and a border) where nothing sets its height.
export const segmentedOptionClass =
  "relative z-10 flex h-full w-full items-center justify-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium leading-none " +
  segmentedOptionColorClass

/**
 * An icon toggle's icon: the usual 16px, drawn a touch heavier so it reads as strongly as a text
 * toggle's medium-weight label (pair with `segmentedIconStroke`).
 */
export const segmentedIconClass = "h-4 w-4 shrink-0"
export const segmentedIconStroke = 2.25

export const segmentedIconOptionClass =
  "relative z-10 flex size-8 items-center justify-center rounded-md leading-none [&_svg]:block " +
  segmentedOptionColorClass
