"use client"

import type { ReactNode } from "react"
import { useRouter } from "next/navigation"
import {
  ROSTER_CSV_IMPORTS,
  rosterCsvImportHint,
  rosterCsvImportSummary,
  rosterCsvPairingDescription,
  type ClearanceCsvDone,
  type CsvImportPending,
  type IconName,
} from "@swimbuzz/shared"
import { useImportTask } from "@/components/ui/ImportTaskProvider"
import { useAthletePairing } from "@/components/meet/AthletePairingProvider"
import type { ClearanceImportKind } from "@/lib/athlete/clearance-import"
import SheetImportButton, { type SheetImportRun } from "@/app/meets/[id]/SheetImportButton"

type ClearanceImportResult = CsvImportPending | ClearanceCsvDone

const KINDS: Array<{ kind: ClearanceImportKind; icon: IconName }> = [
  { kind: "physical", icon: "stethoscope" },
  { kind: "concussion", icon: "brain" },
]

/** For a toast: "Physicals not imported". */
const sentenceStart = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

function ImportHint({ season, kind }: { season: string; kind: ClearanceImportKind }) {
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5">
      {rosterCsvImportHint(kind, season).map(([term, detail]) => (
        <div key={term} className="contents">
          <dt className="font-medium text-foreground">{term}</dt>
          <dd className="text-foreground-secondary">{detail}</dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * Staff: the roster "+" menu's clearance imports — physicals from Ideal Logic's medical clearance
 * CSV, or concussion tests from the SWAY tracker CSV. Every athlete on the season roster gets a
 * value; names that don't match go through the usual pairing dialog, and the toast sums up the
 * result. `trigger` renders each menu item.
 */
export default function ClearanceImportItems({
  season,
  trigger,
}: {
  season: string
  trigger: (item: { label: string; icon: IconName }, openDialog: () => void) => ReactNode
}) {
  const router = useRouter()
  const { startTask } = useImportTask()
  const { requestPairing } = useAthletePairing()

  function finish(kind: ClearanceImportKind, data: ClearanceImportResult): string {
    if (data.pending) return `${sentenceStart(ROSTER_CSV_IMPORTS[kind].noun)} not imported`
    router.refresh()
    return rosterCsvImportSummary(data, season)
  }

  function runImport(kind: ClearanceImportKind, run: SheetImportRun<ClearanceImportResult>) {
    const taskLabel = `Importing ${ROSTER_CSV_IMPORTS[kind].noun}…`
    startTask(
      taskLabel,
      (async () => {
        const data = await run({})
        if (!data.pending) return finish(kind, data)
        // Nothing is saved until the coach pairs (or skips) the unmatched names.
        requestPairing({
          confirmations: data.nameConfirmations,
          roster: data.rosterForPairing,
          description: rosterCsvPairingDescription(kind, season),
          occurrenceNoun: ROSTER_CSV_IMPORTS[kind].occurrenceNoun,
          submitVerb: "Import",
          taskLabel,
          submit: async (nameMappings, rejectedNames) =>
            finish(kind, await run({ nameMappings, rejectedNames, paired: true })),
          onSkip: () =>
            startTask(
              taskLabel,
              (async () =>
                finish(
                  kind,
                  await run({
                    rejectedNames: data.nameConfirmations.map((c) => c.pdfName),
                    paired: true,
                  })
                ))()
            ),
        })
        return `${data.nameConfirmations.length} name${data.nameConfirmations.length === 1 ? "" : "s"} to pair`
      })()
    )
  }

  return (
    <>
      {KINDS.map(({ kind, icon }) => (
        <SheetImportButton<ClearanceImportResult>
          key={kind}
          endpoint={`/api/clearance/import?season=${encodeURIComponent(season)}&kind=${kind}`}
          csvOnly
          title={ROSTER_CSV_IMPORTS[kind].title}
          description={ROSTER_CSV_IMPORTS[kind].description}
          hint={<ImportHint season={season} kind={kind} />}
          trigger={(openDialog) => trigger({ label: ROSTER_CSV_IMPORTS[kind].itemLabel, icon }, openDialog)}
          onImport={(run) => runImport(kind, run)}
        />
      ))}
    </>
  )
}
