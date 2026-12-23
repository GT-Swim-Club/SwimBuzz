"use client"

import type { ReactNode } from "react"
import { useRouter } from "next/navigation"
import { formatSeasonLabel } from "@swimbuzz/shared"
import { useImportTask } from "@/components/ui/ImportTaskProvider"
import {
  useAthletePairing,
  type NameConfirmation,
  type RosterPairingOption,
} from "@/components/meet/AthletePairingProvider"
import SheetImportButton, { type SheetImportRun } from "@/app/meets/[id]/SheetImportButton"

type CcsImportResult =
  | { pending: true; nameConfirmations: NameConfirmation[]; rosterForPairing: RosterPairingOption[] }
  | { pending?: false; updated: number; unchanged: number; unclear: string[]; missing: number; skipped: number }

const TASK_LABEL = "Importing CCS IDs…"

/** Staff: fill in CCS IDs from College Club Swimming's member table. Only IDs change. */
export default function ImportCcsIdsButton({
  season,
  trigger,
}: {
  season: string
  trigger: (openDialog: () => void) => ReactNode
}) {
  const router = useRouter()
  const { startTask } = useImportTask()
  const { requestPairing } = useAthletePairing()

  function finish(data: CcsImportResult): string {
    if (data.pending) return "CCS IDs not imported"
    router.refresh()
    const parts = [`Added ${data.updated} CCS ID${data.updated === 1 ? "" : "s"}`]
    if (data.unchanged > 0) parts.push(`${data.unchanged} already set`)
    if (data.missing > 0) parts.push(`${data.missing} on the ${formatSeasonLabel(season)} roster still without one`)
    if (data.skipped > 0) parts.push(`${data.skipped} row${data.skipped === 1 ? "" : "s"} skipped`)
    const summary = parts.join(" · ")
    return data.unclear.length > 0
      ? `${summary}. Set these by hand, since more than one member could be them: ${data.unclear.join("; ")}`
      : summary
  }

  function runImport(run: SheetImportRun<CcsImportResult>) {
    startTask(
      TASK_LABEL,
      (async () => {
        const data = await run({})
        if (!data.pending) return finish(data)
        // Nothing is saved until the coach pairs (or skips) the unmatched names.
        const names = data.nameConfirmations
        requestPairing({
          confirmations: names,
          roster: data.rosterForPairing,
          description: `These CCS members may be athletes on the ${formatSeasonLabel(season)} roster who don't have a CCS ID yet. Pair the ones that are.`,
          occurrenceNoun: ["member", "members"],
          submitVerb: "Import",
          taskLabel: TASK_LABEL,
          submit: async (nameMappings, rejectedNames) => finish(await run({ nameMappings, rejectedNames, paired: true })),
          onSkip: () =>
            startTask(
              TASK_LABEL,
              (async () => finish(await run({ rejectedNames: names.map((c) => c.pdfName), paired: true })))()
            ),
        })
        return `${names.length} name${names.length === 1 ? "" : "s"} to pair`
      })()
    )
  }

  return (
    <SheetImportButton<CcsImportResult>
      endpoint={`/api/roster/ccs-import?season=${encodeURIComponent(season)}`}
      csvOnly
      title="Import CCS IDs"
      description="Upload the member table from College Club Swimming as a CSV. Only CCS IDs change; no one is added or removed."
      hint={
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5">
          <dt className="font-medium text-foreground">Required</dt>
          <dd className="text-foreground-secondary">First Name, Last Name, Member ID</dd>
          <dt className="font-medium text-foreground">Recommended</dt>
          <dd className="text-foreground-secondary">Last Registration Year (tells apart members with the same name)</dd>
        </dl>
      }
      trigger={trigger}
      onImport={runImport}
    />
  )
}
