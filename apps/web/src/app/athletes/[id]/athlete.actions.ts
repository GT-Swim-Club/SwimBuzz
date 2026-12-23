"use server"

import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { normalizePreferredName } from "@/lib/athlete/athlete-match"
import { DEFAULT_TIME_ZONE, isStaffRole, zonedDayKey, zonedTimeToUtc } from "@swimbuzz/shared"
import { Prisma, type Course } from "@prisma/client"
import { resolveSwimCloudProfilesUpdate } from "@/lib/swim/swimcloud-profiles"
import { uniqueAthleteSlug } from "@/lib/slug"
import { getSession } from "@/lib/auth/session"
import { normalizeSwimForInsert, nextSwimOccurrence } from "@/lib/swim/swim-dedup"
import { isRelayLeadoffSwimTag } from "@/lib/meet/relay-results"
import { syncTeamRecordsSafely } from "@/lib/records/record-sync"
import { removeAthleteSeasons } from "@/lib/athlete/athlete-seasons"
import { applyYearEdits } from "@/lib/athlete/athlete-year"
import { isPlaceholderEmail } from "@/lib/auth/gatech-email"
import { resolveCcsIdUpdate } from "@/lib/athlete/ccs-id"

export type UpdateAthleteInput = {
  firstName?: string
  lastName?: string
  email?: string
  /** Main profile first; replaces the stored list. */
  swimCloudIds?: number[]
  preferredName?: string | null
  gender?: "M" | "F"
  gtid?: string | null
  /** College Club Swimming ID, 5 digits; blank or null clears it. */
  ccsId?: string | null
  /** "YYYY-MM-DD". */
  dob?: string | null
  /** Academic year per season they're on; blank or null clears that season. */
  yearBySeason?: Record<string, string | null>
}

/** GT ids are 9 digits starting with 90 (same shape the attendance Buzzcard scanner expects). */
const GTID_RE = /^90\d{7}$/

async function requireStaff() {
  const session = await getSession()
  if (!session || !isStaffRole(session.user.role)) {
    throw new Error("Forbidden")
  }
  return session
}

/** Same logic as PATCH /api/athletes/[id] — kept in sync manually since the
 * route can't be refactored without risking the mobile-facing contract. */
export async function updateAthlete(athleteId: string, input: UpdateAthleteInput) {
  await requireStaff()

  const athlete = await prisma.athlete.findUnique({ where: { id: athleteId } })
  if (!athlete) throw new Error("Not found")

  const data: Prisma.AthleteUpdateInput = {}

  if (typeof input.firstName === "string") {
    const firstName = input.firstName.trim()
    if (!firstName) throw new Error("First name cannot be empty")
    data.firstName = firstName
  }

  if (typeof input.lastName === "string") {
    const lastName = input.lastName.trim()
    if (!lastName) throw new Error("Last name cannot be empty")
    data.lastName = lastName
  }

  const nextFirstName = typeof data.firstName === "string" ? data.firstName : athlete.firstName
  const nextLastName = typeof data.lastName === "string" ? data.lastName : athlete.lastName
  if (nextFirstName !== athlete.firstName || nextLastName !== athlete.lastName) {
    data.slug = await uniqueAthleteSlug(nextFirstName, nextLastName, athleteId)
  }

  if (input.preferredName !== undefined) {
    data.preferredName = normalizePreferredName(input.preferredName)
  }

  if (input.gender !== undefined && input.gender !== athlete.gender) {
    if (input.gender !== "M" && input.gender !== "F") throw new Error("Choose a gender")
    data.gender = input.gender
  }

  if (input.swimCloudIds !== undefined) {
    Object.assign(
      data,
      await resolveSwimCloudProfilesUpdate(athlete, { swimCloudIds: input.swimCloudIds }, athleteId)
    )
  }

  if (input.gtid !== undefined) {
    const gtid = input.gtid?.trim() || null
    if (gtid !== null) {
      if (!GTID_RE.test(gtid)) throw new Error("GTID must be 9 digits starting with 90")
      // Attendance scans look athletes up by GTID, so it has to stay unique.
      const existing = await prisma.athlete.findFirst({ where: { gtid, id: { not: athleteId } } })
      if (existing) throw new Error("An athlete with this GTID already exists")
    }
    data.gtid = gtid
  }

  if (input.ccsId !== undefined) data.ccsId = await resolveCcsIdUpdate(input.ccsId, athleteId)

  if (input.dob !== undefined) {
    const dob = input.dob?.trim() || null
    if (dob === null) {
      data.dob = null
    } else {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) throw new Error("Enter a valid date of birth")
      // Roster import stores birthdays as midnight Eastern; match it so the day never shifts.
      const instant = zonedTimeToUtc(dob, "00:00", DEFAULT_TIME_ZONE)
      if (Number.isNaN(instant.getTime()) || zonedDayKey(instant, DEFAULT_TIME_ZONE) !== dob) {
        throw new Error("Enter a valid date of birth")
      }
      if (instant.getTime() > Date.now()) throw new Error("Date of birth can't be in the future")
      data.dob = instant
    }
  }

  if (input.yearBySeason !== undefined) {
    Object.assign(data, applyYearEdits(athlete, input.yearBySeason))
  }

  let email: string | null = null
  if (typeof input.email === "string") {
    email = input.email.trim().toLowerCase()
    // Blank keeps an athlete without an email on their placeholder (the form shows it blank).
    if (!email) {
      const current = await prisma.user.findUnique({ where: { id: athlete.userId }, select: { email: true } })
      if (!current || !isPlaceholderEmail(current.email)) throw new Error("Email cannot be empty")
    }
  }
  if (email) {
    const existingUser = await prisma.user.findUnique({ where: { email } })
    if (existingUser && existingUser.id !== athlete.userId) {
      throw new Error("Another user already has this email")
    }
  }

  if (email === "") email = null

  if (Object.keys(data).length === 0 && email === null) {
    throw new Error("No valid fields to update")
  }

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.athlete.update({ where: { id: athleteId }, data })

    const nameChanged = data.firstName !== undefined || data.lastName !== undefined
    if (email !== null || nameChanged) {
      await tx.user.update({
        where: { id: athlete.userId },
        data: {
          ...(email !== null ? { email } : {}),
          ...(nameChanged ? { name: `${result.firstName} ${result.lastName}` } : {})}})
    }

    return result
  })
  // Record holders' names and genders come from the roster.
  if (data.firstName !== undefined || data.lastName !== undefined || data.preferredName !== undefined || data.gender !== undefined) await syncTeamRecordsSafely()

  // When the slug changed, the page the caller is on (old slug) would 404 on re-render, so it
  // skips the revalidation: the client swaps in the new URL and calls router.refresh() itself.
  if (updated.slug === athlete.slug) revalidatePath("/athletes/[id]", "page")
  // The roster's gender filter and grouping read it.
  if (data.gender !== undefined) revalidatePath("/athletes")
  return updated
}

/** Same logic as PATCH /api/athletes/[id]/seasons. Returns the seasons left. */
export async function removeAthleteFromSeasons(athleteId: string, seasons: string[]) {
  await requireStaff()
  const remaining = await removeAthleteSeasons(athleteId, seasons)
  revalidatePath("/athletes")
  revalidatePath("/athletes/[id]", "page")
  return remaining
}

/** Same logic as DELETE /api/athletes/[id]. */
export async function deleteAthlete(athleteId: string) {
  await requireStaff()

  const athlete = await prisma.athlete.findUnique({
    where: { id: athleteId },
    include: { user: { select: { id: true, role: true, staffTitle: true } } }})
  if (!athlete) throw new Error("Not found")

  await prisma.$transaction(async (tx) => {
    await tx.swim.deleteMany({ where: { athleteId } })
    await tx.athlete.delete({ where: { id: athleteId } })
    if (athlete.user?.role === "ATHLETE" && athlete.user.staffTitle == null) {
      await tx.user.delete({ where: { id: athlete.user.id } })
    }
  })
  await syncTeamRecordsSafely()

  revalidatePath("/athletes")
  return { ok: true }
}

export type AddAthleteSwimInput = {
  athleteId: string
  event: string
  course: string
  date: string
  meet?: string
  timeMs: number
}

/** Same logic as POST /api/swims (used by both web and mobile) — kept in
 * sync manually since the route can't be refactored without risking the
 * mobile-facing contract. */
export async function addAthleteSwim(input: AddAthleteSwimInput) {
  const session = await getSession()
  if (!session || !isStaffRole(session.user.role)) {
    throw new Error("Forbidden")
  }

  const { athleteId, event, timeMs, course, date } = input
  if (!athleteId || !event || !Number.isFinite(timeMs) || !course || !date) {
    throw new Error("Missing required swim fields")
  }

  const base = normalizeSwimForInsert({
    athleteId,
    event,
    timeMs,
    course: course as Course,
    date,
    source: "manual",
    meet: input.meet})

  let occurrence = await nextSwimOccurrence(prisma, base)

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const created = await prisma.swim.create({ data: { ...base, occurrence } })
      revalidatePath("/athletes/[id]", "page")
      return created
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        occurrence++
        continue
      }
      throw err
    }
  }

  throw new Error("Could not save swim — too many matching duplicates")
}

/** Same logic as DELETE /api/swims/[id]. */
export async function deleteAthleteSwim(swimId: string) {
  const session = await getSession()
  if (!session || !isStaffRole(session.user.role)) {
    throw new Error("Forbidden")
  }

  const swim = await prisma.swim.findUnique({ where: { id: swimId } })
  if (!swim) throw new Error("Not found")
  if (swim.source !== "manual") {
    throw new Error("Only manually logged swims can be deleted")
  }
  if (isRelayLeadoffSwimTag(swim.tags)) {
    throw new Error("Relay leadoff swims can only be edited through the relay")
  }

  await prisma.swim.delete({ where: { id: swimId } })
  if (swim.meetId) await syncTeamRecordsSafely()
  revalidatePath("/athletes/[id]", "page")
  return { ok: true }
}
