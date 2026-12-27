import { formatSeasonLabel } from "./format"

/**
 * The roster "+" menu's CSV imports (CCS IDs, physicals, concussion tests): what each says and what
 * the API answers, for the web dialog and the phone's import screen.
 */

export type ClearanceCsvKind = "physical" | "concussion"
export type RosterCsvImportKind = "ccs" | ClearanceCsvKind

/** A name in the file to pair with a roster athlete (`athleteId`: the suggested one). */
export type CsvNameConfirmation = {
  pdfName: string
  athleteId?: string
  athleteName?: string
  occurrences: number
}

/** Nothing is saved until the names are paired (or skipped) and the file is sent again. */
export type CsvImportPending = {
  pending: true
  nameConfirmations: CsvNameConfirmation[]
  rosterForPairing: Array<{ id: string; firstName: string; lastName: string }>
}

export type ClearanceCsvDone = {
  pending?: false
  season: string
  kind: ClearanceCsvKind
  changed: number
  incomplete: number
  complete: number
  unmatched: Array<{ rowNumber: number; label: string }>
  rosterSize: number
  warnings: string[]
}

export type CcsCsvDone = {
  pending?: false
  updated: number
  unchanged: number
  unclear: string[]
  missing: number
  skipped: number
}

export type RosterCsvImportResult = CsvImportPending | ClearanceCsvDone | CcsCsvDone

export const ROSTER_CSV_IMPORTS: Record<
  RosterCsvImportKind,
  {
    /** The "+" menu's item. */
    itemLabel: string
    title: string
    noun: string
    description: string
    /** One occurrence of a name in the file, singular and plural. */
    occurrenceNoun: [string, string]
  }
> = {
  ccs: {
    itemLabel: "Import CCS IDs",
    title: "Import CCS IDs",
    noun: "CCS IDs",
    description:
      "Upload the member table from College Club Swimming as a CSV. Only CCS IDs change; no one is added or removed.",
    occurrenceNoun: ["member", "members"],
  },
  physical: {
    itemLabel: "Import physicals",
    title: "Import Physicals",
    noun: "physicals",
    description:
      "Upload CSV from Ideal Logic → Members → Members → Select Incomplete → Medical Clearance → Download Spreadsheet",
    occurrenceNoun: ["row", "rows"],
  },
  concussion: {
    itemLabel: "Import concussion tests",
    title: "Import Concussion Tests",
    noun: "concussion tests",
    description: "Upload the Swim tab of the Club Sports SWAY Tracker as a CSV",
    occurrenceNoun: ["row", "rows"],
  },
}

/** What the import reads from the file, as term and detail. */
export function rosterCsvImportHint(kind: RosterCsvImportKind, season: string): Array<[string, string]> {
  const roster = `the ${formatSeasonLabel(season)} roster`
  if (kind === "ccs") {
    return [
      ["Required", "First Name, Last Name, Member ID"],
      ["Recommended", "Last Registration Year (tells apart members with the same name)"],
    ]
  }
  return kind === "physical"
    ? [
        ["Listed", "Physical marked incomplete"],
        ["Not listed", `Physical marked complete for everyone else on ${roster}`],
      ]
    : [
        ["Complete", "SWAY Status “Complete” — concussion test marked complete"],
        ["Incomplete", `Any other status (Not Started, Retake…), or not in the tracker but on ${roster}`],
      ]
}

/** Above the names to pair. */
export function rosterCsvPairingDescription(kind: RosterCsvImportKind, season: string): string {
  if (kind === "ccs") {
    return `These CCS members may be athletes on the ${formatSeasonLabel(season)} roster who don't have a CCS ID yet. Pair the ones that are.`
  }
  return kind === "physical"
    ? "These names from Ideal Logic didn't match anyone on the season's roster. Pair them to an athlete so their physical is marked incomplete — anyone left unpaired on the roster is marked complete."
    : "These names from the SWAY tracker look close to someone on the season's roster. Pair them to import their concussion test — anyone on the roster left unpaired is marked incomplete."
}

/** The finished import in one line. */
export function rosterCsvImportSummary(data: ClearanceCsvDone | CcsCsvDone, season: string): string {
  if ("kind" in data) {
    const missing = data.kind === "physical" ? "without a physical" : "without a concussion test"
    const parts = [`${data.incomplete} ${missing}`, `${data.complete} complete`]
    // The SWAY tracker covers the whole club, so its unmatched count is mostly non-swimmers.
    if (data.kind === "physical" && data.unmatched.length > 0) parts.push(`${data.unmatched.length} unmatched`)
    return parts.join(" · ")
  }
  const parts = [`Added ${data.updated} CCS ID${data.updated === 1 ? "" : "s"}`]
  if (data.unchanged > 0) parts.push(`${data.unchanged} already set`)
  if (data.missing > 0) parts.push(`${data.missing} on the ${formatSeasonLabel(season)} roster still without one`)
  if (data.skipped > 0) parts.push(`${data.skipped} row${data.skipped === 1 ? "" : "s"} skipped`)
  const summary = parts.join(" · ")
  return data.unclear.length > 0
    ? `${summary}. Set these by hand, since more than one member could be them: ${data.unclear.join("; ")}`
    : summary
}
