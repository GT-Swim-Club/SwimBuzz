import { useState } from "react"
import { rosterCsvFilename, rosterPdfFilename } from "@swimbuzz/shared"
import { downloadBlob } from "@/components/ui/export-menu"
import type { RosterFilters } from "@/lib/roster/roster-filters"

export type RosterExportFormat = "pdf" | "csv"

export type RosterShare = {
  /** The format being exported, if any. */
  busy: RosterExportFormat | null
  error: string | null
  clearError: () => void
  download: (format: RosterExportFormat) => Promise<void>
}

/**
 * Download PDF or CSV of the roster as the page shows it (season, filters and search), built
 * server-side like the mobile app's Share PDF / Share CSV. Run from Share in the toolbar's
 * three-dot menu (RosterMenu).
 */
export function useRosterShare({
  season,
  filters,
  query,
}: {
  /** null = every season. */
  season: string | null
  filters: RosterFilters
  query: string
}): RosterShare {
  const [busy, setBusy] = useState<RosterExportFormat | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function download(format: RosterExportFormat) {
    const label = format === "pdf" ? "PDF" : "CSV"
    setBusy(format)
    setError(null)
    try {
      const params = new URLSearchParams()
      if (season) params.set("season", season)
      for (const [key, value] of Object.entries(filters)) if (value !== "all") params.set(key, value)
      if (query) params.set("q", query)
      const res = await fetch(`/api/roster/${format}?${params.toString()}`)
      if (!res.ok) throw new Error(`Could not export ${label}`)
      downloadBlob(await res.blob(), format === "pdf" ? rosterPdfFilename(season) : rosterCsvFilename(season))
    } catch {
      setError(`Could not export ${label}`)
    } finally {
      setBusy(null)
    }
  }

  return { busy, error, clearError: () => setError(null), download }
}
