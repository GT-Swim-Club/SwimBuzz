"use client"

import { useLayoutEffect, type RefObject } from "react"
import { getPageScrollArea } from "@/lib/page-scroll"

/** Shortest a menu is made when it fits neither below nor above its button. */
const MIN_HEIGHT = 120
/** Space kept above and below a menu. */
const EDGE_Y = 8

/**
 * Keeps a dropdown's panel inside the window while `open` (see DropdownPanel). It hangs a little under
 * its button, inside a `relative` wrapper around it:
 * - it slides sideways just far enough to stay `edgePx` inside the window;
 * - without room for all of it below the button, it opens above instead. When neither side has room
 *   it takes the bigger one and scrolls.
 *
 * `beside` is for a flyout next to its row: it slides up rather than flipping over it.
 *
 * Re-checked as the window (or the visible part, over a keyboard) and the panel change size; the
 * panel stays on its side as long as it fits there. Sizes are read as
 * they'll be once it has scaled in, and a menu above its button grows from its bottom edge.
 */
export function useKeepInWindow(
  ref: RefObject<HTMLElement | null>,
  open: boolean,
  { edgePx = 16, beside = false }: { edgePx?: number; beside?: boolean } = {}
) {
  useLayoutEffect(() => {
    const el = ref.current
    if (!open || !el) return
    let above = false

    const fit = () => {
      const scrolled = el.scrollTop
      for (const prop of ["translate", "top", "bottom", "maxHeight", "overflowY", "transformOrigin"] as const) {
        el.style[prop] = ""
      }
      const style = getComputedStyle(el)
      const width = el.offsetWidth
      const height = el.offsetHeight
      // In the page's flow (a flyout opened under its row on a phone): nothing to place.
      if (!width || style.position === "static") return

      // The panel may still be scaled down, opening: undo that around the point it scales from.
      const rect = el.getBoundingClientRect()
      const [originX, originY] = style.transformOrigin.split(" ").map(parseFloat)
      const scale = rect.width / width
      const left = rect.left - originX * (1 - scale)
      const top = rect.top - originY * (1 - scale)

      const viewportWidth = document.documentElement.clientWidth
      const right = left + width
      const shiftX =
        left < edgePx
          ? edgePx - left
          : right > viewportWidth - edgePx
            ? Math.max(edgePx - left, viewportWidth - edgePx - right)
            : 0

      const visual = window.visualViewport
      const bottomEdge = (visual ? visual.offsetTop + visual.height : window.innerHeight) - EDGE_Y
      const inDialog = el.parentElement?.closest('[role="dialog"], header, nav') != null
      const topEdge = (inDialog ? 0 : (getPageScrollArea()?.top ?? 0)) + EDGE_Y

      let shiftY = 0
      const anchor = el.offsetParent?.getBoundingClientRect()
      if (beside) {
        shiftY = Math.min(0, Math.max(topEdge - top, bottomEdge - (top + height)))
      } else if (anchor) {
        const gap = Math.max(0, top - anchor.bottom)
        const below = bottomEdge - top
        const over = anchor.top - gap - topEdge
        if (above ? height > over : height > below) {
          above = height <= below ? false : height <= over ? true : over > below
        }
        if (above) {
          el.style.top = "auto"
          el.style.bottom = `calc(100% + ${gap}px)`
          el.style.transformOrigin = `${(originX / width) * 100}% 100%`
        }
        const room = above ? over : below
        // Scrolling would cut off flyouts beside the menu, so a menu with those is left whole.
        const hasFlyouts = viewportWidth > 560 && el.querySelector("[aria-haspopup]") != null
        if (height > room && !hasFlyouts) {
          el.style.maxHeight = `${Math.max(MIN_HEIGHT, room)}px`
          el.style.overflowY = "auto"
          el.scrollTop = scrolled
        }
      }
      if (shiftX || shiftY) el.style.translate = `${shiftX}px ${shiftY}px`
    }

    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(el)
    window.addEventListener("resize", fit)
    window.visualViewport?.addEventListener("resize", fit)
    return () => {
      observer.disconnect()
      window.removeEventListener("resize", fit)
      window.visualViewport?.removeEventListener("resize", fit)
    }
  }, [ref, open, edgePx, beside])
}
