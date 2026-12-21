"use client"

import { useLayoutEffect, useRef } from "react"

/**
 * For a dropdown panel positioned off its button: while `open`, slides the panel sideways just far
 * enough to keep it `edgePx` inside the window (re-checked as the window resizes). Attach the
 * returned ref to the panel. The slide uses the `translate` property, so the panel's own
 * transform classes still apply.
 */
export function useKeepInWindow<T extends HTMLElement = HTMLDivElement>(open: boolean, edgePx = 16) {
  const ref = useRef<T>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!open || !el) return
    const fit = () => {
      el.style.translate = ""
      const rect = el.getBoundingClientRect()
      const viewport = document.documentElement.clientWidth
      const shift =
        rect.left < edgePx
          ? edgePx - rect.left
          : rect.right > viewport - edgePx
            ? Math.max(edgePx - rect.left, viewport - edgePx - rect.right)
            : 0
      if (shift) el.style.translate = `${shift}px 0`
    }
    fit()
    window.addEventListener("resize", fit)
    return () => window.removeEventListener("resize", fit)
  }, [open, edgePx])

  return ref
}
