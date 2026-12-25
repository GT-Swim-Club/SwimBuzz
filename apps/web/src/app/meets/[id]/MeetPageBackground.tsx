"use client"

import { useEffect, useState } from "react"
import { getPageScrollArea } from "@/lib/page-scroll"

type MeetPageBackgroundProps = {
  bannerUrl: string
}

type Frame = { top: number; left: number; width: number; height: number | string }

/**
 * Meet banner as a fixed page background. It's pinned to the visible `#page-scroll`
 * area (below the nav, excluding its scrollbar), so it fills the page however short
 * the content is and stays put while the page scrolls. On phones, where the document
 * scrolls, it's as tall as the window gets, so Safari's toolbar condensing doesn't resize it.
 */
export default function MeetPageBackground({ bannerUrl }: MeetPageBackgroundProps) {
  const [frame, setFrame] = useState<Frame | null>(null)

  useEffect(() => {
    const scroller = document.getElementById("page-scroll")
    if (!scroller) return

    function measure() {
      const area = getPageScrollArea()
      if (!area) return
      setFrame({
        top: area.top,
        left: scroller!.getBoundingClientRect().left,
        width: scroller!.clientWidth,
        height: area.documentScrolls ? "100lvh" : area.height,
      })
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(scroller)
    window.addEventListener("resize", measure)
    return () => {
      observer.disconnect()
      window.removeEventListener("resize", measure)
    }
  }, [])

  if (!frame) return null

  return (
    <div className="pointer-events-none fixed overflow-hidden" style={frame} aria-hidden>
      <div
        className="absolute inset-0 bg-cover bg-center"
        style={{ backgroundImage: `url(${bannerUrl})` }}
      />
      <div className="absolute inset-0 bg-background/88 dark:bg-background/90" />
    </div>
  )
}
