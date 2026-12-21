"use client"

import { useEffect, useState } from "react"

/**
 * Keeps an overlay (drawer, sheet) mounted while it animates in and out. Render it while
 * `mounted`, and drive its enter/exit transition from `visible`: `visible` turns on a frame after
 * mounting (so the closed state paints first and the transition runs) and off as soon as `open`
 * does, with the unmount following `durationMs` later.
 */
export function usePresence(open: boolean, durationMs: number) {
  const [mounted, setMounted] = useState(open)
  const [visible, setVisible] = useState(open)

  // Adjusted during render rather than in an effect, so neither lags a frame behind `open`.
  if (open && !mounted) setMounted(true)
  if (!open && visible) setVisible(false)

  useEffect(() => {
    if (open) {
      let inner = 0
      const outer = requestAnimationFrame(() => {
        inner = requestAnimationFrame(() => setVisible(true))
      })
      return () => {
        cancelAnimationFrame(outer)
        cancelAnimationFrame(inner)
      }
    }
    const timer = setTimeout(() => setMounted(false), durationMs)
    return () => clearTimeout(timer)
  }, [open, durationMs])

  return { mounted, visible }
}
