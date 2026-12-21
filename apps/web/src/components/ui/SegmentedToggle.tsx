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
  const items = Children.toArray(children)
  const [visualIndex, setVisualIndex] = useState(selectedIndex)
  const [pill, setPill] = useState({ x: 0, y: 0, width: 0, height: 0, ready: false })
  const [animate, setAnimate] = useState(false)

  useLayoutEffect(() => {
    setVisualIndex(selectedIndex)
  }, [selectedIndex])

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
        slot.querySelector<HTMLElement>("a, button, [role='tab'], [role='radio']") ??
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
          className={
            fullWidth
              ? "relative z-10 flex min-w-0 flex-1 items-center justify-center"
              : "relative z-10 flex items-center justify-center"
          }
          onPointerDown={() => {
            setAnimate(true)
            setVisualIndex(index)
          }}
        >
          {child}
        </div>
      ))}
    </div>
  )
}

// py-2 makes a text toggle 36px tall (its track adds 2px a side and a border) where nothing sets its height.
export const segmentedOptionClass = (active: boolean) =>
  "relative z-10 flex h-full w-full items-center justify-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium leading-none transition-colors duration-200 " +
  (active
    ? "text-accent"
    : "text-foreground-secondary hover:text-foreground")

/**
 * An icon toggle's icon: the usual 16px, drawn a touch heavier so it reads as strongly as a text
 * toggle's medium-weight label (pair with `segmentedIconStroke`).
 */
export const segmentedIconClass = "h-4 w-4 shrink-0"
export const segmentedIconStroke = 2.25

export const segmentedIconOptionClass = (active: boolean) =>
  "relative z-10 flex size-8 items-center justify-center rounded-md leading-none [&_svg]:block transition-colors duration-200 " +
  (active
    ? "text-accent"
    : "text-foreground-secondary hover:text-foreground")
