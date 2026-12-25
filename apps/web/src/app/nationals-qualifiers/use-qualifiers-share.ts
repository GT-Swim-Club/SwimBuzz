import { useState } from "react"
import { nationalsQualifiersPdfFilename } from "@swimbuzz/shared"
import { downloadBlob } from "@/components/ui/export-menu"

export type QualifiersShare = {
  busy: boolean
  error: string | null
  clearError: () => void
  downloadPdf: () => Promise<void>
}

/**
 * Download PDF of the qualifiers as the page shows them (season, gender, grouping and search),
 * under the Nationals meet's order of events, laid out server-side like the mobile app's Share PDF.
 * Run from Share in the toolbar's three-dot menu (NationalsMenu).
 */
export function useQualifiersShare({
  season,
  gender,
  byEvent,
  query,
}: {
  season: string
  gender: "all" | "M" | "F"
  byEvent: boolean
  query: string
}): QualifiersShare {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function downloadPdf() {
    setBusy(true)
    setError(null)
    try {
      const params = new URLSearchParams({ season })
      if (gender !== "all") params.set("gender", gender)
      if (byEvent) params.set("group", "event")
      if (query) params.set("q", query)
      const res = await fetch(`/api/qualifiers/pdf?${params.toString()}`)
      if (!res.ok) throw new Error("Could not export PDF")
      downloadBlob(await res.blob(), nationalsQualifiersPdfFilename(season))
    } catch {
      setError("Could not export PDF")
    } finally {
      setBusy(false)
    }
  }

  return { busy, error, clearError: () => setError(null), downloadPdf }
}
