import { Gender } from "@prisma/client"
import {
  effectiveYearBySeason,
  formatSeasonLabel,
  prefillYearForSeason,
  type YearBySeason,
} from "@swimbuzz/shared"
import { isClientDisconnected, throwIfDisconnected } from "@/lib/client-disconnect"
import { prisma } from "@/lib/prisma"
import {
  buildAthleteLookup,
  matchAthleteIdFast,
  parseRosterName,
  type AthleteLookup,
} from "@/lib/athlete/athlete-match"
import { uniqueAthleteSlug } from "@/lib/slug"
import { athleteYearData } from "@/lib/athlete/athlete-year"
import { MAX_SWIMCLOUD_IDS } from "@/lib/swim/swimcloud-id"
import type { ParsedRosterCsvRow } from "@/lib/roster/roster-csv"

export type RosterImportAthlete = {
  id: string
  userId: string
  firstName: string
  lastName: string
  preferredName: string | null
  gender: Gender
  seasons: string[]
  swimCloudIds: number[]
  gtid: string | null
  ccsId: string | null
  dob: Date | null
  year: string | null
  /** Academic year per season (legacy `year` folded in until the backfill runs). */
  yearBySeason: YearBySeason
  userEmail: string
}

export type RosterImportInput = {
  firstName: string
  lastName: string
  gender: Gender
  email?: string
  preferredName?: string | null
  gtid?: string | null
  ccsId?: string | null
  dob?: Date | null
  year?: string | null
  /** Main profile first. */
  swimCloudIds?: number[]
}

export type RosterImportContext = {
  roster: RosterImportAthlete[]
  lookup: AthleteLookup
  bySwimCloudId: Map<number, RosterImportAthlete>
  byEmail: Map<string, RosterImportAthlete>
  byGtid: Map<string, RosterImportAthlete>
}

export async function loadRosterImportContext(): Promise<RosterImportContext> {
  const athletes = await prisma.athlete.findMany({
    select: {
      id: true,
      userId: true,
      firstName: true,
      lastName: true,
      preferredName: true,
      gender: true,
      seasons: true,
      swimCloudIds: true,
      gtid: true,
      ccsId: true,
      dob: true,
      year: true,
      yearBySeason: true,
      user: { select: { email: true } },
    },
  })

  const roster: RosterImportAthlete[] = athletes.map((athlete) => ({
    id: athlete.id,
    userId: athlete.userId,
    firstName: athlete.firstName,
    lastName: athlete.lastName,
    preferredName: athlete.preferredName,
    gender: athlete.gender,
    seasons: athlete.seasons,
    swimCloudIds: athlete.swimCloudIds,
    gtid: athlete.gtid,
    ccsId: athlete.ccsId,
    dob: athlete.dob,
    year: athlete.year,
    yearBySeason: effectiveYearBySeason(athlete),
    userEmail: athlete.user.email,
  }))

  const bySwimCloudId = new Map<number, RosterImportAthlete>()
  const byEmail = new Map<string, RosterImportAthlete>()
  const byGtid = new Map<string, RosterImportAthlete>()
  for (const athlete of roster) {
    for (const id of athlete.swimCloudIds) bySwimCloudId.set(id, athlete)
    byEmail.set(athlete.userEmail.toLowerCase(), athlete)
    const gtid = athlete.gtid?.trim()
    if (gtid && !byGtid.has(gtid)) byGtid.set(gtid, athlete)
  }

  return {
    roster,
    lookup: buildAthleteLookup(roster),
    bySwimCloudId,
    byEmail,
    byGtid,
  }
}

export function findAthleteForImport(
  input: RosterImportInput,
  context: RosterImportContext
): RosterImportAthlete | null {
  if (input.email) {
    const byMail = context.byEmail.get(input.email.toLowerCase())
    if (byMail) return byMail
  }

  const gtid = input.gtid?.trim()
  if (gtid) {
    const byGtid = context.byGtid.get(gtid)
    if (byGtid) return byGtid
  }

  for (const id of input.swimCloudIds ?? []) {
    const bySwimCloud = context.bySwimCloudId.get(id)
    if (bySwimCloud) return bySwimCloud
  }

  const athleteId = matchAthleteIdFast(`${input.firstName} ${input.lastName}`, context.lookup)
  if (!athleteId) return null

  return context.roster.find((athlete) => athlete.id === athleteId) ?? null
}

export function swimCloudIdConflict(
  _input: RosterImportInput,
  _athlete: RosterImportAthlete | null,
  _context: RosterImportContext
): RosterImportAthlete | null {
  return null
}

function isPlaceholderEmail(email: string): boolean {
  const lower = email.toLowerCase()
  return lower.endsWith("@roster.placeholder") || lower.endsWith("@swimcloud.placeholder")
}

const athleteSelect = {
  id: true,
  userId: true,
  firstName: true,
  lastName: true,
  preferredName: true,
  gender: true,
  seasons: true,
  swimCloudIds: true,
  gtid: true,
  ccsId: true,
  dob: true,
  year: true,
  yearBySeason: true,
  user: { select: { email: true } },
} as const

function toRosterAthlete(updated: {
  id: string
  userId: string
  firstName: string
  lastName: string
  preferredName: string | null
  gender: Gender
  seasons: string[]
  swimCloudIds: number[]
  gtid: string | null
  ccsId: string | null
  dob: Date | null
  year: string | null
  yearBySeason: unknown
  user: { email: string }
}): RosterImportAthlete {
  return {
    id: updated.id,
    userId: updated.userId,
    firstName: updated.firstName,
    lastName: updated.lastName,
    preferredName: updated.preferredName,
    gender: updated.gender,
    seasons: updated.seasons,
    swimCloudIds: updated.swimCloudIds,
    gtid: updated.gtid ?? null,
    ccsId: updated.ccsId ?? null,
    dob: updated.dob ?? null,
    year: updated.year ?? null,
    yearBySeason: effectiveYearBySeason(updated),
    userEmail: updated.user.email,
  }
}

/** Apply CSV email onto the athlete's user, claiming orphan users that hold the address. */
async function applyImportEmail(
  athlete: RosterImportAthlete,
  nextEmail: string
): Promise<void> {
  const email = nextEmail.toLowerCase()
  if (email === athlete.userEmail.toLowerCase()) return

  const conflict = await prisma.user.findUnique({
    where: { email },
    include: { athlete: { select: { id: true } } },
  })

  if (!conflict) {
    await prisma.user.update({
      where: { id: athlete.userId },
      data: { email },
    })
    return
  }

  // Another athlete already owns this email.
  if (conflict.athlete && conflict.athlete.id !== athlete.id) return

  // Orphan user (or this athlete's user under a different code path) already has the email.
  // Point the athlete at that user and drop the placeholder account when needed.
  if (conflict.id === athlete.userId) return

  const oldUserId = athlete.userId
  await prisma.$transaction(async (tx) => {
    await tx.athlete.update({
      where: { id: athlete.id },
      data: { userId: conflict.id },
    })
    if (isPlaceholderEmail(athlete.userEmail)) {
      await tx.user.delete({ where: { id: oldUserId } }).catch(() => undefined)
    }
  })
}

/**
 * SwimCloud IDs after an import row: the row's IDs first (so its leftmost is the
 * main profile), then stored IDs the row didn't list, up to MAX_SWIMCLOUD_IDS.
 * Undefined when the row has no SwimCloud IDs, which keeps the stored list.
 */
function importedSwimCloudProfiles(
  input: RosterImportInput,
  athlete?: RosterImportAthlete
) {
  if (!input.swimCloudIds?.length) return undefined
  const swimCloudIds = [...new Set([...input.swimCloudIds, ...(athlete?.swimCloudIds ?? [])])]
  return { swimCloudIds: swimCloudIds.slice(0, MAX_SWIMCLOUD_IDS) }
}

export async function mergeImportAthlete(
  athlete: RosterImportAthlete,
  input: RosterImportInput,
  season: string
): Promise<RosterImportAthlete> {
  const seasons = athlete.seasons.includes(season)
    ? athlete.seasons
    : [...athlete.seasons, season]

  // The row's year for this season; with none, keep what's stored, else step up from the
  // nearest other season (FR → SO → JR → SR) so joining a new season starts one year on.
  const years = { ...athlete.yearBySeason }
  const year = input.year?.trim() || years[season] || prefillYearForSeason(years, season)
  if (year) years[season] = year

  if (input.email) {
    await applyImportEmail(athlete, input.email)
  }

  const updated = await prisma.athlete.update({
    where: { id: athlete.id },
    data: {
      seasons,
      firstName: input.firstName,
      lastName: input.lastName,
      gender: input.gender,
      // A filled preferred-name cell replaces whatever is stored. A blank cell
      // leaves an existing preferred name alone.
      ...(input.preferredName ? { preferredName: input.preferredName } : {}),
      ...(input.gtid != null ? { gtid: input.gtid } : {}),
      ...(input.ccsId ? { ccsId: input.ccsId } : {}),
      ...(input.dob != null ? { dob: input.dob } : {}),
      ...athleteYearData(years, seasons),
      ...importedSwimCloudProfiles(input, athlete),
    },
    select: athleteSelect,
  })

  const nextName = `${input.firstName} ${input.lastName}`
  await prisma.user.update({
    where: { id: updated.userId },
    data: { name: nextName },
  })

  return toRosterAthlete(updated)
}

/** A new athlete's years: the row's year for the imported season, if it has one. */
function importYearData(input: RosterImportInput, season: string) {
  const year = input.year?.trim()
  return athleteYearData(year ? { [season]: year } : {}, [season])
}

/** A new athlete from an import row. Needs a real @gatech.edu email so they can sign in. */
export async function createImportAthlete(
  input: RosterImportInput & { email: string },
  season: string
): Promise<RosterImportAthlete> {
  const email = input.email.toLowerCase()
  const preferredName = input.preferredName ?? null

  const existingUser = await prisma.user.findUnique({
    where: { email },
    include: { athlete: true },
  })

  // Reuse an existing user account that has no athlete profile yet.
  if (existingUser && !existingUser.athlete) {
    const slug = await uniqueAthleteSlug(input.firstName, input.lastName)
    const athlete = await prisma.athlete.create({
      data: {
        userId: existingUser.id,
        slug,
        firstName: input.firstName,
        lastName: input.lastName,
        preferredName,
        gender: input.gender,
        seasons: [season],
        ...(input.gtid != null ? { gtid: input.gtid } : {}),
        ...(input.ccsId ? { ccsId: input.ccsId } : {}),
        ...(input.dob != null ? { dob: input.dob } : {}),
        ...importYearData(input, season),
        ...importedSwimCloudProfiles(input),
      },
      select: athleteSelect,
    })

    if (existingUser.name !== `${input.firstName} ${input.lastName}`) {
      await prisma.user.update({
        where: { id: existingUser.id },
        data: { name: `${input.firstName} ${input.lastName}`, role: "ATHLETE" },
      })
    }

    return toRosterAthlete(athlete)
  }

  if (existingUser?.athlete) {
    throw new Error(`${email} already belongs to another athlete`)
  }

  const user = await prisma.user.create({
    data: {
      email,
      name: `${input.firstName} ${input.lastName}`,
      role: "ATHLETE",
    },
  })

  const slug = await uniqueAthleteSlug(input.firstName, input.lastName)
  const athlete = await prisma.athlete.create({
    data: {
      userId: user.id,
      slug,
      firstName: input.firstName,
      lastName: input.lastName,
      preferredName,
      gender: input.gender,
      seasons: [season],
      ...(input.gtid != null ? { gtid: input.gtid } : {}),
      ...(input.ccsId ? { ccsId: input.ccsId } : {}),
      ...(input.dob != null ? { dob: input.dob } : {}),
      ...importYearData(input, season),
      ...importedSwimCloudProfiles(input),
    },
    select: athleteSelect,
  })

  return toRosterAthlete(athlete)
}

export function registerImportAthlete(
  context: RosterImportContext,
  athlete: RosterImportAthlete
): void {
  const existing = context.roster.find((entry) => entry.id === athlete.id)
  if (existing) {
    const oldEmail = existing.userEmail.toLowerCase()
    const oldSwimCloudIds = existing.swimCloudIds
    Object.assign(existing, athlete)
    if (oldEmail !== athlete.userEmail.toLowerCase()) {
      context.byEmail.delete(oldEmail)
    }
    const nextSwimCloudIds = athlete.swimCloudIds
    for (const id of oldSwimCloudIds) {
      if (!nextSwimCloudIds.includes(id) && context.bySwimCloudId.get(id)?.id === athlete.id) {
        context.bySwimCloudId.delete(id)
      }
    }
  } else {
    context.roster.push(athlete)
  }

  context.lookup = buildAthleteLookup(context.roster)
  for (const id of athlete.swimCloudIds) context.bySwimCloudId.set(id, athlete)
  context.byEmail.set(athlete.userEmail.toLowerCase(), athlete)
  const gtid = athlete.gtid?.trim()
  if (gtid) context.byGtid.set(gtid, athlete)
}

export type RosterImportRowOutcome = {
  row: number
  action: "created" | "updated" | "skipped"
  name: string
  detail?: string
}

export type RosterImportSummary = {
  created: number
  updated: number
  /** Dropped from the season */
  removed: number
  /** Of `removed`, deleted from the DB (no seasons left, no swims or history) */
  deleted: number
  deletedNames: string[]
  parsed: number
  errors: Array<{ row: number; message: string }>
  /** Rows skipped because they'd create a new athlete without a @gatech.edu email ("Last, First"). */
  missingEmail: string[]
  rowOutcomes: RosterImportRowOutcome[]
}

export type RosterImportProgress = {
  /** 0–1 completion across the whole import */
  progress: number
  detail: string
}

/** Share of the progress bar given to writing rows; the rest is dropping leftover athletes. */
const ROW_PROGRESS_SHARE = 0.9

/**
 * Replace one season's roster from parsed rows (CSV upload, Google Sheets, ...).
 * Each row updates a matched athlete or creates one, then anyone still on that
 * season who was not in the file is taken off it. Other seasons are left alone.
 */
export async function runRosterImport(
  rows: ParsedRosterCsvRow[],
  season: string,
  parseErrors: Array<{ row: number; message: string }>,
  onProgress?: (progress: RosterImportProgress) => void,
  signal?: AbortSignal
): Promise<RosterImportSummary> {
  let created = 0
  let updated = 0
  const errors: RosterImportSummary["errors"] = [...parseErrors]
  const rowOutcomes: RosterImportRowOutcome[] = []
  const missingEmail: string[] = []
  const keptIds = new Set<string>()

  const context = await loadRosterImportContext()

  if (rows.length === 0) {
    return { created, updated, removed: 0, deleted: 0, deletedNames: [], parsed: 0, errors, missingEmail, rowOutcomes }
  }

  for (const [index, row] of rows.entries()) {
    throwIfDisconnected(signal)
    onProgress?.({
      progress: (index / rows.length) * ROW_PROGRESS_SHARE,
      detail: `${index + 1}/${rows.length} athletes · ${row.lastName}, ${row.firstName}`,
    })
    const input: RosterImportInput = {
      firstName: row.firstName,
      lastName: row.lastName,
      gender: row.gender === "F" ? Gender.F : Gender.M,
      ...(row.email ? { email: row.email } : {}),
      ...(row.gtid ? { gtid: row.gtid } : {}),
      ...(row.ccsId ? { ccsId: row.ccsId } : {}),
      ...(row.dob && !Number.isNaN(row.dob.getTime()) ? { dob: row.dob } : {}),
      ...(row.year ? { year: row.year } : {}),
      ...(row.preferredName ? { preferredName: row.preferredName } : {}),
      ...(row.swimCloudIds?.length ? { swimCloudIds: row.swimCloudIds } : {}),
    }

    const existing = findAthleteForImport(input, context)
    // Drop IDs another athlete already holds.
    input.swimCloudIds = input.swimCloudIds?.filter((id) => {
      const owner = context.bySwimCloudId.get(id)
      return !owner || owner.id === existing?.id
    })
    const label = `${row.lastName}, ${row.firstName}`
    // CCS IDs are unique: keep the rest of the row when another athlete already has this one.
    const ccsOwner = input.ccsId
      ? context.roster.find((a) => a.ccsId === input.ccsId && a.id !== existing?.id)
      : undefined
    if (ccsOwner) {
      errors.push({
        row: row.rowNumber,
        message: `${label}: CCS ID ${input.ccsId} already belongs to ${ccsOwner.lastName}, ${ccsOwner.firstName}`,
      })
      delete input.ccsId
    }

    try {
      if (existing) {
        // Keep them on the season even if this row's write fails.
        keptIds.add(existing.id)
        const hadSeason = existing.seasons.includes(season)
        const merged = await mergeImportAthlete(existing, input, season)
        registerImportAthlete(context, merged)
        updated++
        rowOutcomes.push({
          row: row.rowNumber,
          action: "updated",
          name: label,
          detail: hadSeason ? "merged with existing athlete" : `added to ${formatSeasonLabel(season)}`,
        })
        continue
      }

      // Existing athletes update without one, but a new athlete needs a GT email to sign in.
      if (!input.email) {
        const message = row.invalidEmail
          ? `"${row.invalidEmail}" isn't a @gatech.edu email — new athletes need one`
          : "Missing email — new athletes need a @gatech.edu email"
        errors.push({ row: row.rowNumber, message: `${label}: ${message}` })
        missingEmail.push(label)
        rowOutcomes.push({ row: row.rowNumber, action: "skipped", name: label, detail: message })
        continue
      }

      const athlete = await createImportAthlete({ ...input, email: input.email }, season)
      registerImportAthlete(context, athlete)
      keptIds.add(athlete.id)
      created++
      rowOutcomes.push({
        row: row.rowNumber,
        action: "created",
        name: label,
        detail: athlete.userEmail,
      })
    } catch (err) {
      if (isClientDisconnected(err)) throw err
      console.error(`[roster import] row ${row.rowNumber} (${label}) failed:`, err)
      errors.push({
        row: row.rowNumber,
        message: err instanceof Error ? err.message : "Could not save this athlete",
      })
    }
  }

  const dropping = context.roster.filter(
    (athlete) => !keptIds.has(athlete.id) && athlete.seasons.includes(season)
  )
  // One statement per athlete. A wrapping transaction cannot run on the
  // transaction-mode pooler (DATABASE_URL, port 6543).
  for (const [index, athlete] of dropping.entries()) {
    throwIfDisconnected(signal)
    onProgress?.({
      progress: ROW_PROGRESS_SHARE + (index / dropping.length) * (1 - ROW_PROGRESS_SHARE),
      detail: `Removing athletes not in the file · ${index + 1}/${dropping.length}`,
    })
    const remaining = athlete.seasons.filter((entry) => entry !== season)
    await prisma.athlete.update({
      where: { id: athlete.id },
      // The season's year goes with it.
      data: { seasons: remaining, ...athleteYearData(athlete.yearBySeason, remaining) },
    })
  }

  if (dropping.length === 0) {
    onProgress?.({ progress: ROW_PROGRESS_SHARE, detail: "Finishing up" })
  }
  throwIfDisconnected(signal)
  const deletedNames = await deleteDroppedAthletes(
    dropping.filter((athlete) => athlete.seasons.every((entry) => entry === season))
  )

  return {
    created,
    updated,
    removed: dropping.length,
    deleted: deletedNames.length,
    deletedNames,
    parsed: rows.length,
    errors,
    missingEmail,
    rowOutcomes,
  }
}

/**
 * Delete athletes a replace left on no season, unless they have any swims (so a
 * wrong roster upload never forces a times re-import) or other team history:
 * practice attendance, meet sign-ups, or room picks. Their auto-provisioned
 * login goes with them, same as deleting an athlete.
 */
async function deleteDroppedAthletes(candidates: RosterImportAthlete[]): Promise<string[]> {
  if (candidates.length === 0) return []

  const deletable = await prisma.athlete.findMany({
    where: {
      id: { in: candidates.map((athlete) => athlete.id) },
      seasons: { isEmpty: true },
      swims: { none: {} },
      practiceAttendance: { none: {} },
      meetSignups: { none: {} },
      meetRoomPreferences: { none: {} },
      meetRoomAssignments: { none: {} },
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      user: { select: { id: true, role: true, staffTitle: true } },
    },
  })

  const deletedNames: string[] = []
  for (const athlete of deletable) {
    try {
      await prisma.$transaction(async (tx) => {
        await tx.athlete.delete({ where: { id: athlete.id } })
        if (athlete.user.role === "ATHLETE" && athlete.user.staffTitle == null) {
          await tx.user.delete({ where: { id: athlete.user.id } })
        }
      })
      deletedNames.push(`${athlete.lastName}, ${athlete.firstName}`)
    } catch (err) {
      // Leave them off the roster but in the DB; the season removal already happened.
      console.error(`[roster import] could not delete ${athlete.id}:`, err)
    }
  }
  return deletedNames
}

export { parseRosterName as parseSwimCloudName } from "@/lib/athlete/athlete-match"

export type SwimCloudRosterRow = {
  swimmer_name: string
  swimmer_ID: string
}

export async function applySwimCloudRosterImport(
  roster: SwimCloudRosterRow[],
  _season: string,
  gender: Gender
) {
  let linked = 0
  let unmatched = 0
  let skippedConflict = 0
  let alreadyLinked = 0
  const context = await loadRosterImportContext()

  // Only match against athletes of this gender — roster itself comes from CSV.
  const genderRoster = context.roster.filter((athlete) => athlete.gender === gender)
  const matchContext: RosterImportContext = {
    roster: genderRoster,
    lookup: buildAthleteLookup(genderRoster),
    bySwimCloudId: context.bySwimCloudId,
    byEmail: context.byEmail,
    byGtid: context.byGtid,
  }

  for (const swimmer of roster) {
    const swimCloudId = parseInt(swimmer.swimmer_ID, 10)
    if (!swimCloudId || swimCloudId <= 0) continue

    const { firstName, lastName } = parseRosterName(swimmer.swimmer_name.trim())
    if (!firstName || !lastName) continue

    const input: RosterImportInput = {
      firstName,
      lastName,
      gender,
      swimCloudIds: [swimCloudId],
    }

    const existing = findAthleteForImport(input, matchContext)
    if (!existing) {
      unmatched++
      continue
    }

    const conflict = swimCloudIdConflict(input, existing, context)
    if (conflict) {
      console.warn(
        `[roster swimcloud ids] SwimCloud ID ${swimCloudId} conflict for ${firstName} ${lastName}`
      )
      skippedConflict++
      continue
    }

    if (existing.swimCloudIds.includes(swimCloudId)) {
      alreadyLinked++
      continue
    }

    if (existing.swimCloudIds.length > 0) {
      // Keep the existing IDs; do not add to them from a SwimCloud name match.
      alreadyLinked++
      continue
    }

    const updated = await prisma.athlete.update({
      where: { id: existing.id },
      data: { swimCloudIds: [swimCloudId] },
      select: athleteSelect,
    })

    const rosterAthlete = toRosterAthlete(updated)
    registerImportAthlete(context, rosterAthlete)
    // Keep matchContext maps in sync for later rows in this batch
    registerImportAthlete(matchContext, rosterAthlete)
    linked++
  }

  return {
    created: 0,
    updated: linked,
    linked,
    unmatched,
    skippedConflict,
    alreadyLinked,
    total: roster.length,
  }
}
