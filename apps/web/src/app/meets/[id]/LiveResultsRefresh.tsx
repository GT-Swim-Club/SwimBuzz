"use client"

import { useRouter } from "next/navigation"
import { useEffect } from "react"

const EVERY_MS = 12_000

/** Keeps the meet page current while an intrasquad's results are being posted; idle in a hidden tab. */
export default function LiveResultsRefresh() {
  const router = useRouter()
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh()
    }, EVERY_MS)
    return () => clearInterval(timer)
  }, [router])
  return null
}
