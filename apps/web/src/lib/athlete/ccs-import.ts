import { normalizeCcsId } from "@swimbuzz/shared"
import {
  buildAthleteLookup,
  buildExactAthleteIndex,
  exactNameMatches,
  findNearMatchAthlete,
  isRejectedPdfName,
  matchAthleteIdFast,
  nameMatchKey,
  parseFirstNameWithPreferredName,
  resolveMappedAthleteId,
  type RosterAthlete,
} from "@/lib/athlete/athlete-match"

// Fills in CCS IDs from College Club Swimming's member table (its CSV: First Name, Last Name,
// Member ID, Last Registration Year, …). It lists every member the club has ever had, so names are
// matched to athletes from every season and most unmatched ones are nobody we need. Someone who
// registered twice is listed twice with different IDs. Nothing but the ID is ever changed.

export type CcsMember = {
  /** "Last, First". */
  name: string
  /** The same member by the nickname in "First (Nick)", when there is one. */
  alias: string | null
  ccsId: string
  /** "2026-2027", the last season they registered for; "" when the file doesn't say. */
  lastSeason: string
}

export type CcsImportAthlete = RosterAthlete & { seasons: string[]; ccsId: string | null }

export function parseCcsMembers(values: string[][]): { members: CcsMember[]; skipped: number } | { error: string } {
  const clean = (value: string | undefined) => (value ?? "").trim().toLowerCase().replace(/\s+/g, " ")
  const headerRow = values.findIndex((row) => {
    const cells = row.map(clean)
    return cells.includes("first name") && cells.includes("last name")
  })
  const header = headerRow >= 0 ? values[headerRow].map(clean) : []
  const first = header.indexOf("first name")
  const last = header.indexOf("last name")
  const id = header.findIndex((h) => h === "member id" || h === "ccs id")
  const season = header.indexOf("last registration year")
  if (headerRow < 0 || id < 0) {
    return { error: "This doesn't look like the CCS member table. It needs First Name, Last Name and Member ID columns." }
  }

  const members: CcsMember[] = []
  let skipped = 0
  for (const row of values.slice(headerRow + 1)) {
    if (row.every((cell) => !cell?.trim())) continue
    const { firstName, preferredName } = parseFirstNameWithPreferredName(row[first] ?? "")
    const lastName = (row[last] ?? "").trim()
    const ccsId = normalizeCcsId(row[id] ?? "")
    if (!firstName || !lastName || !ccsId) {
      skipped++
      continue
    }
    members.push({
      name: `${lastName}, ${firstName}`,
      alias: preferredName ? `${lastName}, ${preferredName}` : null,
      ccsId,
      lastSeason: season >= 0 ? (row[season] ?? "").trim() : "",
    })
  }
  return { members, skipped }
}

/** Newest registration first. */
const byNewest = (a: CcsMember, b: CcsMember) => b.lastSeason.localeCompare(a.lastSeason)

/**
 * The athlete's own registration among members with their name: the newest from a season they were
 * on, else the newest. Null when two are equally new.
 */
function pickMember(members: CcsMember[], athlete: CcsImportAthlete): CcsMember | null {
  const inSeason = members.filter((m) => athlete.seasons.includes(m.lastSeason))
  const [best, next] = (inSeason.length > 0 ? inSeason : members).slice().sort(byNewest)
  return best && next && best.lastSeason === next.lastSeason ? null : (best ?? null)
}

const words = (text: string) => text.toLowerCase().split(/[\s-]+/).filter((word) => word.length > 2)

/** The one athlete with this first name and part of this last name: "Garcia, Alvaro" ↔ "Garcia Alvarez, Alvaro". */
function findPartialLastNameMatch(name: string, athletes: CcsImportAthlete[]) {
  const [last, first] = name.split(", ")
  const lastWords = words(last)
  const matches = athletes.filter(
    (a) =>
      [a.firstName, a.preferredName].some((n) => n?.toLowerCase() === first.toLowerCase()) &&
      words(a.lastName).some((word) => lastWords.includes(word))
  )
  return matches.length === 1 ? { athleteId: matches[0].id, firstName: matches[0].firstName, lastName: matches[0].lastName } : null
}

export type CcsImportResolution = {
  /** New IDs to store. */
  updates: Array<{ athleteId: string; ccsId: string }>
  /** Athletes who already had an ID that stays. */
  unchanged: number
  /** "Last, First" of athletes several members could be; left for staff to set by hand. */
  unclear: string[]
  /** Unmatched members who may be someone on `season` without an ID. */
  toPair: Array<{ pdfName: string; athleteId?: string; athleteName?: string; occurrences: number }>
}

export function resolveCcsImport(
  members: CcsMember[],
  athletes: CcsImportAthlete[],
  season: string,
  nameMappings: Record<string, string> | null,
  rejectedNames: string[] | null
): CcsImportResolution {
  const byId = new Map(athletes.map((a) => [a.id, a]))
  const index = buildExactAthleteIndex(athletes)
  const lookup = buildAthleteLookup(athletes)

  // Exact names (and staff pairings) first; the looser match (Josh ↔ Joshua) only fills gaps.
  const exact = new Map<string, CcsMember[]>()
  const loose = new Map<string, CcsMember[]>()
  const unclearIds = new Set<string>()
  const unmatched: CcsMember[] = []
  const add = (to: Map<string, CcsMember[]>, athleteId: string, member: CcsMember) =>
    to.set(athleteId, [...(to.get(athleteId) ?? []), member])

  for (const member of members) {
    const mapped = resolveMappedAthleteId(member.name, nameMappings)
    if (mapped && byId.has(mapped)) {
      add(exact, mapped, member)
      continue
    }
    const ids = [...new Set([member.name, member.alias].flatMap((n) => (n ? exactNameMatches(n, index) : [])))]
    if (ids.length === 1) {
      add(exact, ids[0], member)
      continue
    }
    if (ids.length > 1) {
      // Athletes sharing a name: only the registration's season can tell them apart.
      const inSeason = ids.filter((id) => byId.get(id)!.seasons.includes(member.lastSeason))
      if (inSeason.length === 1) add(exact, inSeason[0], member)
      else ids.forEach((id) => unclearIds.add(id))
      continue
    }
    const id = matchAthleteIdFast(member.name, lookup)
    if (id) add(loose, id, member)
    else unmatched.push(member)
  }

  const idsInFile = new Set(members.map((m) => m.ccsId))
  const holders = new Map(athletes.flatMap((a) => (a.ccsId ? [[a.ccsId, a.id] as const] : [])))
  const updates: CcsImportResolution["updates"] = []
  let unchanged = 0
  const settled = new Set<string>()
  for (const athlete of athletes) {
    // A stored ID the table knows is right, even under another name; anything else is a typo.
    if (athlete.ccsId && idsInFile.has(athlete.ccsId)) {
      unchanged++
      settled.add(athlete.id)
      unclearIds.delete(athlete.id)
      continue
    }
    const candidates = exact.get(athlete.id) ?? loose.get(athlete.id)
    if (!candidates) continue
    const free = candidates.filter((m) => !holders.has(m.ccsId))
    if (free.length === 0) continue
    const member = pickMember(free, athlete)
    if (!member) {
      unclearIds.add(athlete.id)
      continue
    }
    unclearIds.delete(athlete.id)
    settled.add(athlete.id)
    updates.push({ athleteId: athlete.id, ccsId: member.ccsId })
  }

  // Of the leftover names, only ones close to someone on this season still missing an ID.
  const missing = athletes.filter((a) => a.seasons.includes(season) && !settled.has(a.id) && !unclearIds.has(a.id))
  const missingLastNames = new Set(missing.map((a) => a.lastName.trim().toLowerCase()))
  const toPair = new Map<string, CcsImportResolution["toPair"][number]>()
  for (const { name } of unmatched) {
    if (isRejectedPdfName(name, rejectedNames)) continue
    const near = findNearMatchAthlete(name, missing) ?? findPartialLastNameMatch(name, missing)
    if (!near && !missingLastNames.has(name.split(",")[0].toLowerCase())) continue
    const key = nameMatchKey(name) ?? name.toLowerCase()
    const seen = toPair.get(key)
    if (seen) seen.occurrences++
    else {
      toPair.set(key, {
        pdfName: name,
        ...(near ? { athleteId: near.athleteId, athleteName: `${near.firstName} ${near.lastName}` } : {}),
        occurrences: 1,
      })
    }
  }

  return {
    updates,
    unchanged,
    unclear: [...unclearIds].map((id) => `${byId.get(id)!.lastName}, ${byId.get(id)!.firstName}`).sort(),
    toPair: [...toPair.values()].sort((a, b) => a.pdfName.localeCompare(b.pdfName)),
  }
}
