import type { ReactNode } from "react"
import ResizableSidebarLayout from "@/components/ui/ResizableSidebarLayout"

/**
 * Two-column meet layout: a resizable ledger sidebar beside the main content (the roster summary).
 * Stacked on a phone (≤900px) it reads like the sidebar, top to bottom: `lead` (the highlights),
 * the rest of the ledger (countdown, competition, travel, photos), then the roster summary.
 */
export default function MeetLedgerLayout({
  lead,
  ledger,
  children,
}: {
  lead?: ReactNode
  ledger: ReactNode
  children: ReactNode
}) {
  return (
    <ResizableSidebarLayout
      sidebar={
        <>
          {lead ? <div className="flex flex-col">{lead}</div> : null}
          {ledger}
        </>
      }
      storageKey="swimbuzz-meet-ledger-width-v2"
      defaultWidth={420}
      minWidth={280}
      maxWidth={640}
      sidebarClassName="gap-4"
      mainClassName="gap-8"
    >
      {children}
    </ResizableSidebarLayout>
  )
}
