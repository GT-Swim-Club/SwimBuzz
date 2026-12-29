"use client"

import { useEffect, useRef, useState } from "react"
import { toPng } from "html-to-image"
import { relayShareFilename, relayShareText, type MeetHeaderDetails, type RelayShareEvent } from "@swimbuzz/shared"
import { useImportTask } from "@/components/ui/ImportTaskProvider"
import DropdownPanel from "@/components/ui/DropdownPanel"
import ActionIcon from "@/components/ui/ActionIcon"
import HoverDetail from "@/components/ui/HoverDetail"
import {
  CheckIcon,
  CopyTextMenuIcon,
  PdfMenuIcon,
  PngMenuIcon,
  downloadBlob,
} from "@/components/ui/export-menu"
import RelaysExportCapture from "./RelaysExportCapture"
import RelayPngPickerModal from "./RelayPngPickerModal"

/** Transparent 1×1 GIF, used if the meet icon can't be inlined into the image. */
const IMAGE_PLACEHOLDER = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"

const MENU_ITEM =
  "flex w-full items-center gap-2 whitespace-nowrap px-3 py-2 text-left text-sm text-foreground hover:bg-fill"

const SHARE_TOAST_ID = "relay-share"
const TRY_AGAIN = "Something went wrong. Try again."

/** Share menu for the published relays: Copy as text, Download PNG (all or picked events), Download PDF. */
export default function ShareRelaysButton({
  meetId,
  meetName,
  details,
  iconUrl,
  events,
}: {
  meetId: string
  meetName: string
  /** Date and location for the PNG's header. */
  details: MeetHeaderDetails
  iconUrl: string | null
  /** Published relays only, in display order. */
  events: RelayShareEvent[]
}) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState<"png" | "pdf" | null>(null)
  const [copied, setCopied] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const { showError, dismissTask } = useImportTask()
  const rootRef = useRef<HTMLDivElement>(null)
  const captureRef = useRef<HTMLDivElement>(null)
  const copiedTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener("pointerdown", onPointerDown)
    return () => document.removeEventListener("pointerdown", onPointerDown)
  }, [open])

  useEffect(() => {
    return () => {
      if (copiedTimeoutRef.current) clearTimeout(copiedTimeoutRef.current)
    }
  }, [])

  async function capturePngBlob(node: HTMLElement | null): Promise<Blob> {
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

  async function downloadPng(node: HTMLElement | null) {
    setBusy("png")
    dismissTask(SHARE_TOAST_ID)
    setOpen(false)
    try {
      downloadBlob(await capturePngBlob(node), relayShareFilename(meetName, "png"))
      setPickerOpen(false)
    } catch {
      showError(SHARE_TOAST_ID, "Could not export image", TRY_AGAIN)
    } finally {
      setBusy(null)
    }
  }

  async function copyText() {
    dismissTask(SHARE_TOAST_ID)
    try {
      await navigator.clipboard.writeText(relayShareText({ meetName, details, events }))
      setCopied(true)
      if (copiedTimeoutRef.current) clearTimeout(copiedTimeoutRef.current)
      copiedTimeoutRef.current = setTimeout(() => setCopied(false), 2000)
    } catch {
      showError(SHARE_TOAST_ID, "Could not copy text", TRY_AGAIN)
    }
  }

  async function downloadPdf() {
    setBusy("pdf")
    dismissTask(SHARE_TOAST_ID)
    setOpen(false)
    try {
      // Built server-side from the published relays, like the mobile app's Share PDF.
      const res = await fetch(`/api/meets/${encodeURIComponent(meetId)}/relays/pdf`)
      if (!res.ok) throw new Error("Could not export PDF")
      downloadBlob(await res.blob(), relayShareFilename(meetName, "pdf"))
    } catch {
      showError(SHARE_TOAST_ID, "Could not export PDF", TRY_AGAIN)
    } finally {
      setBusy(null)
    }
  }

  const label =
    busy === "png"
      ? "Exporting image…"
      : busy === "pdf"
        ? "Exporting PDF…"
        : "Share relays"

  return (
    <div ref={rootRef} className="relative flex shrink-0 flex-col items-end gap-1">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        disabled={Boolean(busy)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Share relays"
        className="group relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background transition-colors hover:bg-fill disabled:opacity-40"
      >
        <ActionIcon kind="share" className="h-5 w-5" />
        {!open && <HoverDetail label={label} />}
      </button>
      <DropdownPanel
        open={open}
        edgePx={8}
        role="menu"
        className="z-40 w-max overflow-hidden rounded-lg border border-border bg-background-elevated py-1 shadow-md"
      >
        <button type="button" role="menuitem" onClick={() => void copyText()} className={MENU_ITEM}>
          {copied ? <CheckIcon className="h-4 w-4 shrink-0" /> : <CopyTextMenuIcon className="h-4 w-4 shrink-0" />}
          {copied ? "Copied" : "Copy as text"}
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => void downloadPng(captureRef.current)}
          className={MENU_ITEM}
        >
          <PngMenuIcon className="h-4 w-4 shrink-0" />
          Download PNG
        </button>
        {events.length > 1 ? (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false)
              setPickerOpen(true)
            }}
            className={MENU_ITEM}
          >
            <PngMenuIcon className="h-4 w-4 shrink-0" />
            Download PNG of…
          </button>
        ) : null}
        <button type="button" role="menuitem" onClick={() => void downloadPdf()} className={MENU_ITEM}>
          <PdfMenuIcon className="h-4 w-4 shrink-0" />
          Download PDF
        </button>
      </DropdownPanel>
      {pickerOpen ? (
        <RelayPngPickerModal
          open
          onClose={() => setPickerOpen(false)}
          meetName={meetName}
          details={details}
          iconUrl={iconUrl}
          events={events}
          busy={busy === "png"}
          onDownload={(node) => void downloadPng(node)}
        />
      ) : null}
      <div aria-hidden className="pointer-events-none absolute left-[-10000px] top-0">
        <div ref={captureRef} className="w-fit">
          <RelaysExportCapture meetName={meetName} details={details} iconUrl={iconUrl} events={events} />
        </div>
      </div>
    </div>
  )
}
