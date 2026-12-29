"use client"

import { useEffect, useRef, useState } from "react"
import { toPng } from "html-to-image"
import {
  recordHistoryExportFilename,
  recordsAsOfLabel,
  recordsExportFilename,
  topTimesExportFilename,
  type TeamAllRecordHistoryResponse,
  type TeamAllTopTimesResponse,
  type TeamRecordRow,
  type TopTimesMode,
} from "@swimbuzz/shared"
import DropdownPanel from "@/components/ui/DropdownPanel"
import ActionIcon from "@/components/ui/ActionIcon"
import HoverDetail from "@/components/ui/HoverDetail"
import { PdfMenuIcon, PngMenuIcon, downloadBlob } from "@/components/ui/export-menu"
import RecordsExportCapture from "./RecordsExportCapture"

/** Transparent 1×1 GIF, used if the logo can't be inlined into the image. */
const IMAGE_PLACEHOLDER = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"

const MENU_ITEM =
  "flex w-full items-center gap-2 whitespace-nowrap px-3 py-2 text-left text-sm text-foreground hover:bg-fill"

/** Where the PDF's logo comes from in the browser; the PDF goes without it if it can't be fetched. */
async function fetchLogoPng(path: string): Promise<Uint8Array | null> {
  return fetch(path)
    .then((res) => (res.ok ? res.arrayBuffer() : null))
    .then((buffer) => (buffer ? new Uint8Array(buffer) : null))
    .catch(() => null)
}

/**
 * Share menu for the records sheet: Download PNG and Download PDF, both genders whichever is shown.
 * With `topTimes` (the Top 10 view) it offers just Download PDF of that gender's top 10 in that mode,
 * and with `history` (the History view) just Download PDF of that gender's record history.
 */
export default function ShareRecordsButton({
  rows,
  lastSwimDate,
  topTimes,
  history,
}: {
  rows: TeamRecordRow[]
  /** The latest imported swim's day: the PNG's "Rev." date. */
  lastSwimDate: string | null
  /** `data` is the top 10 already on screen: the PDF is laid out from it in the browser, at once. */
  topTimes?: { gender: "F" | "M"; mode: TopTimesMode; data?: TeamAllTopTimesResponse }
  /** `data` is the history already on screen, laid out the same way. */
  history?: { gender: "F" | "M"; data?: TeamAllRecordHistoryResponse }
}) {
  const pdfOnly = Boolean(topTimes || history)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState<"png" | "pdf" | null>(null)
  const [error, setError] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const captureRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener("pointerdown", onPointerDown)
    return () => document.removeEventListener("pointerdown", onPointerDown)
  }, [open])

  async function downloadPng() {
    setBusy("png")
    setError(null)
    setOpen(false)
    try {
      const node = captureRef.current
      if (!node) throw new Error("Nothing to capture")
      await document.fonts.ready
      const dataUrl = await toPng(node, {
        pixelRatio: 3,
        cacheBust: true,
        backgroundColor: getComputedStyle(document.documentElement).getPropertyValue("--brand-color-bg-container").trim() || undefined,
        imagePlaceholder: IMAGE_PLACEHOLDER,
        width: node.scrollWidth,
        height: node.scrollHeight,
      })
      downloadBlob(await (await fetch(dataUrl)).blob(), recordsExportFilename("png"))
    } catch {
      setError("Could not export image")
    } finally {
      setBusy(null)
    }
  }

  async function downloadPdf() {
    setBusy("pdf")
    setError(null)
    setOpen(false)
    try {
      if (topTimes?.data) {
        const { buildTopTimesPdf, TOP_TIMES_LOGO_PATH } = await import("@/lib/records/top-times-pdf")
        const doc = buildTopTimesPdf({ data: topTimes.data, logoPng: await fetchLogoPng(TOP_TIMES_LOGO_PATH) })
        downloadBlob(doc.output("blob"), topTimesExportFilename(topTimes.gender, topTimes.mode))
        return
      }
      if (history?.data) {
        const [{ buildRecordHistoryPdf }, { RECORDS_LOGO_PATH }] = await Promise.all([
          import("@/lib/records/record-history-pdf"),
          import("@/lib/records/records-card-pdf"),
        ])
        const doc = buildRecordHistoryPdf({ data: history.data, logoPng: await fetchLogoPng(RECORDS_LOGO_PATH) })
        downloadBlob(doc.output("blob"), recordHistoryExportFilename(history.gender))
        return
      }
      // Laid out server-side, like the mobile app's Share PDF.
      const [url, filename] = topTimes
        ? [
            `/api/records/top/pdf?${new URLSearchParams({ gender: topTimes.gender, mode: topTimes.mode })}`,
            topTimesExportFilename(topTimes.gender, topTimes.mode),
          ]
        : history
          ? [
              `/api/records/history/pdf?${new URLSearchParams({ gender: history.gender })}`,
              recordHistoryExportFilename(history.gender),
            ]
          : ["/api/records/pdf", recordsExportFilename("pdf")]
      const res = await fetch(url)
      if (!res.ok) throw new Error("Could not export PDF")
      downloadBlob(await res.blob(), filename)
    } catch {
      setError("Could not export PDF")
    } finally {
      setBusy(null)
    }
  }

  const shareLabel = topTimes ? "Share top 10" : history ? "Share record history" : "Share records"
  const label = busy === "png" ? "Exporting image…" : busy === "pdf" ? "Exporting PDF…" : shareLabel

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => {
          if (!open) {
            setError(null)
          }
          setOpen((value) => !value)
        }}
        disabled={Boolean(busy)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={shareLabel}
        className="group relative inline-flex size-8 shrink-0 items-center justify-center rounded-md text-foreground-secondary transition-colors hover:bg-fill-secondary hover:text-primary disabled:opacity-40"
      >
        <ActionIcon kind="share" className="h-4 w-4" />
        {!open && <HoverDetail label={label} />}
      </button>
      <DropdownPanel
        open={open}
        edgePx={8}
        role="menu"
        className="z-40 w-max overflow-hidden rounded-lg border border-border bg-background-elevated py-1 shadow-md"
      >
        {pdfOnly ? null : (
          <button type="button" role="menuitem" onClick={() => void downloadPng()} className={MENU_ITEM}>
            <PngMenuIcon className="h-4 w-4 shrink-0" />
            Download PNG
          </button>
        )}
        <button type="button" role="menuitem" onClick={() => void downloadPdf()} className={MENU_ITEM}>
          <PdfMenuIcon className="h-4 w-4 shrink-0" />
          Download PDF
        </button>
      </DropdownPanel>
      {error && <p className="absolute right-0 top-full mt-1 whitespace-nowrap text-xs text-error">{error}</p>}
      {/* Mounted while the menu is open (and through an export) so Download PNG can capture at once. */}
      {!pdfOnly && (open || busy === "png") ? (
        <div aria-hidden className="pointer-events-none absolute left-[-10000px] top-0">
          <div ref={captureRef} className="w-fit">
            <RecordsExportCapture rows={rows} asOf={recordsAsOfLabel(lastSwimDate)} />
          </div>
        </div>
      ) : null}
    </div>
  )
}
