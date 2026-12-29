"use client"

import { useLayoutEffect, useRef, type HTMLAttributes, type ReactNode, type RefObject } from "react"
import { createPortal } from "react-dom"
import { useKeepInWindow } from "@/lib/use-keep-in-window"
import { usePresence } from "@/lib/use-presence"

/** How long a dropdown takes to open or close. */
const DROPDOWN_MS = 150

const ORIGINS = {
  "top-left": "origin-top-left",
  "top-right": "origin-top-right",
  "bottom-left": "origin-bottom-left",
  "bottom-right": "origin-bottom-right",
} as const

export type DropdownOrigin = keyof typeof ORIGINS

/**
 * The panel of every dropdown in the app (menus, pickers, searchable lists). It fades and scales in
 * from the corner it hangs from and back out again, staying mounted meanwhile, and stays inside the
 * window. The caller styles it and says when it's `open`.
 *
 * - `under` (the default) hangs it off its button's `align` edge, inside a `relative` wrapper around
 *   the button: below it, or above when there's no room below (see useKeepInWindow).
 * - `beside` is a flyout next to its row, positioned by the caller's classes and slid up to fit.
 * - `manual` leaves the position to the caller's `style` (panels in a `portal`, which would be cut
 *   off where their button is).
 */
export default function DropdownPanel({
  open,
  placement = "under",
  align = "right",
  origin = align === "right" ? "top-right" : "top-left",
  edgePx,
  portal = false,
  keepMounted = false,
  onBackdropClick,
  panelRef,
  as = "div",
  className = "",
  children,
  ...rest
}: Omit<HTMLAttributes<HTMLElement>, "children"> & {
  open: boolean
  placement?: "under" | "beside" | "manual"
  align?: "left" | "right"
  /** The corner it grows from, where that isn't its `align` edge's top. */
  origin?: DropdownOrigin
  /** Space kept beside the window's edges. */
  edgePx?: number
  /** Render it at the end of the page. */
  portal?: boolean
  /** Keep what's inside while closed, e.g. dialogs its items open. */
  keepMounted?: boolean
  /** Covers the page behind it while open, for closing it with a tap outside. */
  onBackdropClick?: () => void
  panelRef?: RefObject<HTMLElement | null>
  as?: "div" | "ul"
  children?: ReactNode
}) {
  const ownRef = useRef<HTMLElement>(null)
  const ref = panelRef ?? ownRef
  const { mounted, visible } = usePresence(open, DROPDOWN_MS)
  useKeepInWindow(ref, open && placement !== "manual", { edgePx, beside: placement === "beside" })
  useFadeOutOnUnmount(ref, open)

  if (!mounted && !keepMounted) return null
  const Tag = as as "div"
  const position = placement === "under" ? `absolute top-[calc(100%+6px)] ${align === "right" ? "right-0" : "left-0"}` : ""
  // Opacity and scale only, so it doesn't fight useKeepInWindow's `translate`.
  const motion = `transition-[opacity,scale] duration-150 ease-out motion-reduce:transition-none ${
    visible ? "scale-100 opacity-100" : "pointer-events-none scale-[0.96] opacity-0"
  }`
  const panel = (
    <>
      {open && onBackdropClick ? <div className="fixed inset-0 z-40" onClick={onBackdropClick} /> : null}
      <Tag
        ref={ref as RefObject<HTMLDivElement | null>}
        className={`${position} ${ORIGINS[origin]} ${motion} ${mounted ? "" : "hidden"} ${className}`}
        {...rest}
      >
        {children}
      </Tag>
    </>
  )
  return portal ? createPortal(panel, document.body) : panel
}

/**
 * When whatever holds an open panel goes away (picking a swimmer puts their name back in the field's
 * place at once), leaves a copy where it was that fades out like any other and removes itself.
 */
function useFadeOutOnUnmount(ref: RefObject<HTMLElement | null>, open: boolean) {
  const openRef = useRef(open)
  useLayoutEffect(() => {
    openRef.current = open
  }, [open])
  useLayoutEffect(
    () => () => {
      // Read as it goes: the panel comes and goes while its holder stays mounted.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      const el = ref.current
      if (!openRef.current || !el?.isConnected) return
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
      const rect = el.getBoundingClientRect()
      const copy = el.cloneNode(true) as HTMLElement
      copy.removeAttribute("id")
      copy.setAttribute("aria-hidden", "true")
      copy.inert = true
      Object.assign(copy.style, {
        position: "fixed",
        top: `${rect.top}px`,
        left: `${rect.left}px`,
        right: "auto",
        bottom: "auto",
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        maxWidth: "none",
        maxHeight: "none",
        translate: "none",
        transition: "none",
      })
      document.body.append(copy)
      copy.scrollTop = el.scrollTop
      const fade = copy.animate([{ opacity: 1, scale: 1 }, { opacity: 0, scale: 0.96 }], {
        duration: DROPDOWN_MS,
        easing: "ease-out",
        fill: "forwards",
      })
      fade.onfinish = () => copy.remove()
      fade.oncancel = () => copy.remove()
    },
    [ref]
  )
}
