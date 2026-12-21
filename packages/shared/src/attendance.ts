import type { ClearanceCheck } from "./clearance"
import type { StaffTitle } from "./roles"

/** Buzzcard scanners type the GTID then Enter; GT ids are 9 digits starting with 90. */
const GTID_RE = /90\d{7}/

/**
 * Reduce a scanned/typed value to comparable digits. Some readers emit the bare
 * 9-digit GTID, others wrap it in track data (`;9012345678?`) or separators.
 * Shared so web and mobile can match a scan against the roster instantly, the
 * same way the server resolves it.
 */
export function normalizeGtid(raw: unknown): string | null {
  const digits = String(raw ?? "").replace(/\D+/g, "")
  if (!digits) return null
  if (digits.length === 9) return digits
  const match = GTID_RE.exec(digits)
  if (match) return match[0]
  // Unrecognized shape — keep the digits so the error message can echo them.
  return digits
}

/** One practice check-in, as `/api/practices/[id]/attendance` returns it. */
export type PracticeAttendanceRecord = {
  id: string
  athleteId: string
  athleteSlug: string | null
  name: string
  gender: "M" | "F"
  year: string | null
  /** SCAN = Buzzcard / typed GTID; MANUAL = checked in by name. */
  method: "SCAN" | "MANUAL"
  recordedAt: string
  staffTitle: StaffTitle | null
  /** Staff responses only: clearance checks the athlete is missing. */
  uncleared?: ClearanceCheck[]
}

export type PracticeAttendanceResponse = {
  attendance: PracticeAttendanceRecord[]
  /** Season the practice falls in. */
  season: string
}

export type PracticeCheckInInput = { athleteId: string } | { gtid: string }

export type PracticeCheckInResponse = {
  duplicate: boolean
  record: PracticeAttendanceRecord
  message?: string
}
