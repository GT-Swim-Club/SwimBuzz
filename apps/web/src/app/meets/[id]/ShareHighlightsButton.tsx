"use client"

import { useEffect, useRef, useState } from "react"
import type { MeetHeaderDetails, RosterSummaryPdfRequest } from "@swimbuzz/shared"
import DropdownPanel from "@/components/ui/DropdownPanel"
import ActionIcon from "@/components/ui/ActionIcon"
import HoverDetail from "@/components/ui/HoverDetail"
import { PdfMenuIcon, PngMenuIcon } from "@/components/ui/export-menu"
import { ShareError, useRosterSummaryShare } from "./use-roster-summary-share"

const MENU_ITEM =
  "flex w-full items-center gap-2 whitespace-nowrap px-3 py-2 text-left text-sm text-foreground hover:bg-fill"

/** The highlights card's Share menu: Download PNG or PDF of every page of it on one sheet. */
export default function ShareHighlightsButton({
  meetId,
  meetName,
  details,
  iconUrl,
  buildRequest,
  onOpen,
}: {
  meetId: string
  meetName: string
  /** Date and location for the PNG's header. */
  details: MeetHeaderDetails
  iconUrl: string | null
  buildRequest: () => RosterSummaryPdfRequest
  onOpen?: () => void
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const { busy, busyLabel, error, prepare, downloadPng, downloadPdf, renderCapture } = useRosterSummaryShare({
    meetId,
    meetName,
    details,
    iconUrl,
    buildRequest,
  })

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener("pointerdown", onPointerDown)
    return () => document.removeEventListener("pointerdown", onPointerDown)
  }, [open])

  function choose(download: () => Promise<void>) {
    setOpen(false)
    void download()
  }

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => {
          if (!open) {
            onOpen?.()
            prepare()
          }
          setOpen((value) => !value)
        }}
        disabled={Boolean(busy)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Share highlights"
        className="group relative inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-foreground-secondary transition-colors hover:bg-fill hover:text-foreground disabled:opacity-40 pointer-coarse:h-8 pointer-coarse:w-8"
      >
        <ActionIcon kind="share" className="h-4 w-4" />
        {!open && <HoverDetail label={busyLabel ?? "Share highlights"} />}
      </button>
      <DropdownPanel
        open={open}
        edgePx={8}
        role="menu"
        className="z-40 w-max overflow-hidden rounded-lg border border-border bg-background-elevated py-1 shadow-md"
      >
        <button type="button" role="menuitem" onClick={() => choose(downloadPng)} className={MENU_ITEM}>
          <PngMenuIcon className="h-4 w-4 shrink-0" />
          Download PNG
        </button>
        <button type="button" role="menuitem" onClick={() => choose(downloadPdf)} className={MENU_ITEM}>
          <PdfMenuIcon className="h-4 w-4 shrink-0" />
          Download PDF
        </button>
      </DropdownPanel>
      <ShareError error={error} />
      {renderCapture(open)}
    </div>
  )
}
