"use client"

import { softGoldPillClass } from "@/components/ui/pill-styles"
import type { CSSProperties, Ref } from "react"

/** "Intrasquad" pill beside an intrasquad's name (header, meets list and PNG exports). */
export function IntrasquadBadge({
  className = "",
  style,
  ref,
}: {
  className?: string
  /** Sizes for an export, overriding the pill's own. */
  style?: CSSProperties
  ref?: Ref<HTMLSpanElement>
}) {
  return (
    <span
      ref={ref}
      style={style}
      className={`inline-flex items-center rounded-full ${softGoldPillClass} px-2 py-0.5 text-xs font-semibold uppercase tracking-[0.08em] ${className}`}
    >
      Intrasquad
    </span>
  )
}
