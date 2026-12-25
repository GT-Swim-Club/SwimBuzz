"use client"

import { useEffect, useRef, useState } from "react"
import { toPng } from "html-to-image"
import {
  rosterSummaryPdfFilename,
  rosterSummaryText,
  type MeetHeaderDetails,
  type RosterSummaryPdfRequest,
} from "@swimbuzz/shared"
import { downloadBlob } from "@/components/ui/export-menu"
import RosterSummaryExportCapture from "./RosterSummaryExportCapture"

/** Transparent 1×1 GIF, used if the meet icon can't be inlined into the image. */
const IMAGE_PLACEHOLDER = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"

/**
 * Copy as text, Download PNG and Download PDF of the roster summary as it's shown (or of the
 * highlights card, which exports through the same layout). Call `prepare` as the share options
 * open, and render `renderCapture(open)` beside them: the PNG is captured from that copy.
 */
export function useRosterSummaryShare({
  meetId,
  meetName,
  details,
  iconUrl,
  buildRequest,
}: {
  meetId: string
  meetName: string
  /** Date and location for the PNG's header. */
  details: MeetHeaderDetails
  iconUrl: string | null
  /** The current view (session, mode, filters, search, row toggles) as sections of rows. */
  buildRequest: () => RosterSummaryPdfRequest
}) {
  const [busy, setBusy] = useState<"png" | "pdf" | null>(null)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The view as of opening the menu, rendered off-screen for the PNG while the menu is open.
  const [request, setRequest] = useState<RosterSummaryPdfRequest | null>(null)
  const captureRef = useRef<HTMLDivElement>(null)
  const copiedTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (copiedTimeoutRef.current) clearTimeout(copiedTimeoutRef.current)
    }
  }, [])

  // An export error shows for a few seconds, then gets out of the way of the content under it.
  useEffect(() => {
    if (!error) return
    const timeout = setTimeout(() => setError(null), 4000)
    return () => clearTimeout(timeout)
  }, [error])

  async function capturePngBlob(): Promise<Blob> {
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
    return (await fetch(dataUrl)).blob()
  }

  async function downloadPng() {
    if (!request) return
    setBusy("png")
    setError(null)
    try {
      downloadBlob(await capturePngBlob(), rosterSummaryPdfFilename(meetName, request, "png"))
    } catch {
      setError("Could not export image")
    } finally {
      setBusy(null)
    }
  }

  async function copyText() {
    setError(null)
    try {
      const textRequest = request ?? buildRequest()
      await navigator.clipboard.writeText(rosterSummaryText({ meetName, details, request: textRequest }))
      setCopied(true)
      if (copiedTimeoutRef.current) clearTimeout(copiedTimeoutRef.current)
      copiedTimeoutRef.current = setTimeout(() => setCopied(false), 2000)
    } catch {
      setError("Could not copy text")
    }
  }

  async function downloadPdf() {
    setBusy("pdf")
    setError(null)
    try {
      // Laid out server-side, like the mobile app's Share PDF.
      const pdfRequest = request ?? buildRequest()
      const res = await fetch(`/api/meets/${encodeURIComponent(meetId)}/roster-summary/pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pdfRequest),
      })
      if (!res.ok) throw new Error("Could not export PDF")
      downloadBlob(await res.blob(), rosterSummaryPdfFilename(meetName, pdfRequest))
    } catch {
      setError("Could not export PDF")
    } finally {
      setBusy(null)
    }
  }

  function prepare() {
    setRequest(buildRequest())
    setError(null)
  }

  /** Mounted while the options are open (and through an export) so Download PNG can capture at once. */
  function renderCapture(open: boolean) {
    return (open || busy === "png") && request ? (
      <div aria-hidden className="pointer-events-none absolute left-[-10000px] top-0">
        <div ref={captureRef} className="w-fit">
          <RosterSummaryExportCapture meetName={meetName} details={details} iconUrl={iconUrl} request={request} />
        </div>
      </div>
    ) : null
  }

  const busyLabel = busy === "png" ? "Exporting image…" : busy === "pdf" ? "Exporting PDF…" : null

  return { busy, busyLabel, copied, error, prepare, copyText, downloadPng, downloadPdf, renderCapture }
}

/** A failed export or copy, under the button it came from. */
export function ShareError({ error }: { error: string | null }) {
  return error ? (
    <p
      role="alert"
      className="absolute right-0 top-full z-30 mt-1 whitespace-nowrap rounded-md border border-border bg-background-elevated px-2 py-1 text-xs text-error shadow-md"
    >
      {error}
    </p>
  ) : null
}
