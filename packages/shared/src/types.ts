import type { AppRole, StaffTitle } from "./roles"
import type { AthleteClearanceSummary } from "./athlete-status"

export type SessionUser = {
  id: string
  role: AppRole
  staffTitle?: StaffTitle | null
  name?: string | null
  email?: string | null
  image?: string | null
}

export type MeetSummary = {
  id: string
  slug?: string | null
  name: string
  location?: string | null
  startsAt: string
  endsAt?: string | null
  hasStartTime: boolean
  timeZone: string
  course: string
  season: string
  /** An intrasquad: its times are marked unofficial everywhere but its own pages. */
  unofficial?: boolean
  iconUrl?: string | null
  bannerUrl?: string | null
  _count?: { swims: number }
  /** Distinct roster athletes on this meet (sheets + swims), when computed by the server. */
  athleteCount?: number
}

/**
 * Private practices (owner-only, any user can make them) are switched off for now. The code stays:
 * flip this to true to bring back athletes' New private practice / Save a copy, the coaches'
 * Team/Private toggle, and the All/Team/Mine filter, on web and mobile.
 */
export const PRIVATE_PRACTICES_ENABLED = false

/** TEAM practices follow the publish flow; PRIVATE ones are visible only to their owner. */
export type PracticeVisibility = "TEAM" | "PRIVATE"

/** Which practices a list shows: team + your private ones ("all"), or just one side. */
export type PracticeScope = "all" | "team" | "mine"

export type PracticeSummary = {
  id: string
  slug?: string | null
  title: string
  startsAt: string
  endsAt: string
  timeZone: string
  location: string
  course: string
  focus?: string | null
  tags: string[]
  published: boolean
  visibility: PracticeVisibility
  /** Set only for PRIVATE practices — always the viewer, since nobody else receives them. */
  ownerId?: string | null
  sets?: Array<{ distance?: number | null; title?: string | null }>
  _count?: { sets: number }
  /** Sum of set distances, when computed by the server instead of the `sets` array. */
  totalDistance?: number
}

export type AthleteSummary = {
  id: string
  slug?: string | null
  firstName: string
  lastName: string
  preferredName: string | null
  gender: "M" | "F"
  seasons: string[]
  /** Latest academic year; `athleteYearForSeason` gives a given season's. */
  year?: string | null
  yearBySeason?: unknown
  /** Sent to everyone, as the web roster shows it; the birth date itself is private. */
  age?: number | null
  /** Main profile first; up to MAX_SWIMCLOUD_IDS. */
  swimCloudIds: number[]
  /** When SwimCloud times were last imported; null if never. */
  timesSyncedAt?: string | null
  /** The linked user's id. */
  userId?: string | null
  /** Georgia Tech ID — staff, or the athlete themself; null otherwise. */
  gtid?: string | null
  /** College Club Swimming ID, 5 digits — staff, or the athlete themself; null otherwise. */
  ccsId?: string | null
  /** Physical & concussion test completion (status icons beside the name) — for staff, or the athlete themself. */
  clearance?: AthleteClearanceSummary
  user: {
    name?: string | null
    email?: string | null
    image?: string | null
    staffTitle?: StaffTitle | null
  }
}

export type NotificationItem = {
  id: string
  type: string
  title: string
  body: string
  href?: string | null
  athleteId?: string | null
  /** Tapped; unread items stay highlighted. */
  readAt?: string | null
  /** The list was opened while it was there; unseen and unread items count toward the badge. */
  seenAt?: string | null
  createdAt: string
}

/** Counts toward the bell badge: neither seen in the open list nor read. */
export function isUnseenNotification(item: Pick<NotificationItem, "readAt" | "seenAt">): boolean {
  return !item.readAt && !item.seenAt
}

export type AuthTokens = {
  accessToken: string
  refreshToken: string
  expiresIn: number
  user: SessionUser
}
