"use client"

import type { ReactNode } from "react"
import { useRouter } from "next/navigation"
import {
  ROSTER_CSV_IMPORTS,
  rosterCsvImportHint,
  rosterCsvImportSummary,
  rosterCsvPairingDescription,
  type CcsCsvDone,
  type CsvImportPending,
} from "@swimbuzz/shared"
import { useImportTask } from "@/components/ui/ImportTaskProvider"
import { useAthletePairing } from "@/components/meet/AthletePairingProvider"
import SheetImportButton, { type SheetImportRun } from "@/app/meets/[id]/SheetImportButton"

type CcsImportResult = CsvImportPending | CcsCsvDone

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
    return rosterCsvImportSummary(data, season)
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
          description: rosterCsvPairingDescription("ccs", season),
          occurrenceNoun: ROSTER_CSV_IMPORTS.ccs.occurrenceNoun,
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
      title={ROSTER_CSV_IMPORTS.ccs.title}
      description={ROSTER_CSV_IMPORTS.ccs.description}
      hint={
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5">
          {rosterCsvImportHint("ccs", season).map(([term, detail]) => (
            <div key={term} className="contents">
              <dt className="font-medium text-foreground">{term}</dt>
              <dd className="text-foreground-secondary">{detail}</dd>
            </div>
          ))}
        </dl>
      }
      trigger={trigger}
      onImport={runImport}
    />
  )
}
