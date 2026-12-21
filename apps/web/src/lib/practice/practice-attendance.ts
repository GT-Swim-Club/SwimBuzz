import { prisma } from "@/lib/prisma"
import { athleteYearForSeason, normalizeGtid, seasonFromDate, type StaffTitle } from "@swimbuzz/shared"

export { normalizeGtid }

export const attendanceAthleteSelect = {
  id: true,
  slug: true,
  firstName: true,
  lastName: true,
  gender: true,
  year: true,
  userId: true,
} as const

export type AttendanceAthlete = {
  id: string
  slug: string | null
  firstName: string
  lastName: string
  gender: "M" | "F"
  year: string | null
  userId: string
}

export type AttendanceRecord = {
  id: string
  athleteId: string
  athleteSlug: string | null
  name: string
  gender: "M" | "F"
  year: string | null
  method: "SCAN" | "MANUAL"
  recordedAt: string
  staffTitle: StaffTitle | null
}

export function attendanceDisplayName(athlete: {
  firstName: string
  lastName: string
}): string {
  return `${athlete.firstName} ${athlete.lastName}`.trim()
}

export function serializeAttendance(record: {
  id: string
  athleteId: string
  method: string
  recordedAt: Date
  athlete: {
    slug: string | null
    firstName: string
    lastName: string
    gender: string
    year: string | null
    yearBySeason?: unknown
    seasons?: string[]
    user?: { staffTitle: StaffTitle | null } | null
  }
}): AttendanceRecord {
  return {
    id: record.id,
    athleteId: record.athleteId,
    athleteSlug: record.athlete.slug,
    name: attendanceDisplayName(record.athlete),
    gender: record.athlete.gender === "F" ? "F" : "M",
    // The year they were in when checked in, not their latest.
    year: athleteYearForSeason(record.athlete, seasonFromDate(record.recordedAt.toISOString().slice(0, 10))),
    method: record.method === "MANUAL" ? "MANUAL" : "SCAN",
    recordedAt: record.recordedAt.toISOString(),
    staffTitle: record.athlete.user?.staffTitle ?? null,
  }
}

/**
 * Resolve a scanned Buzzcard value to a roster athlete. Stored GTIDs come from
 * spreadsheet imports and may carry dashes or spaces, so compare on digits.
 */
export async function findAthleteByGtid(scanned: string): Promise<AttendanceAthlete | null> {
  const normalized = normalizeGtid(scanned)
  if (!normalized) return null

  const exact = await prisma.athlete.findFirst({
    where: { gtid: normalized },
    select: attendanceAthleteSelect,
  })
  if (exact) return { ...exact, gender: exact.gender === "F" ? "F" : "M" }

  const candidates = await prisma.athlete.findMany({
    where: { NOT: { gtid: null } },
    select: { ...attendanceAthleteSelect, gtid: true },
  })
  const match = candidates.find((a) => normalizeGtid(a.gtid) === normalized)
  if (!match) return null
  return {
    id: match.id,
    slug: match.slug,
    firstName: match.firstName,
    lastName: match.lastName,
    gender: match.gender === "F" ? "F" : "M",
    year: match.year,
    userId: match.userId,
  }
}

/** User ids of athletes checked in to a practice — drives the comment badge. */
export async function attendedUserIds(practiceId: string): Promise<string[]> {
  const rows = await prisma.practiceAttendance.findMany({
    where: { practiceId },
    select: { athlete: { select: { userId: true } } },
  })
  return Array.from(new Set(rows.map((r) => r.athlete.userId)))
}
