import { zonedDayKey } from "./zoned-parts"

/**
 * Notification toggles, one per kind of notification. Each covers both the in-app list and push.
 * The server (`/api/notifications/preferences`, the web settings action) accepts exactly these keys.
 */
export const NOTIFICATION_PREFERENCE_KEYS = [
  "practicePublished",
  "meetRosterInfo",
  "relayLineups",
  "nationalCuts",
  "teamRecords",
  "practiceComments",
  "profileChanges",
] as const

export type NotificationPreferenceKey = (typeof NOTIFICATION_PREFERENCE_KEYS)[number]

export type NotificationPreferences = Record<NotificationPreferenceKey, boolean>

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  practicePublished: true,
  meetRosterInfo: true,
  relayLineups: true,
  nationalCuts: true,
  teamRecords: true,
  practiceComments: true,
  profileChanges: true,
}

export function isNotificationPreferenceKey(value: unknown): value is NotificationPreferenceKey {
  return typeof value === "string" && (NOTIFICATION_PREFERENCE_KEYS as readonly string[]).includes(value)
}

export const NOTIFICATION_PREFERENCE_META: {
  key: NotificationPreferenceKey
  label: string
  description: string
  /** Shown instead of `description` to someone with an athlete profile. */
  athleteDescription?: string
  /** Only sent to people with an athlete profile (staff who swim included). */
  athletesOnly?: boolean
  /** Only sent to coaches and exec. */
  staffOnly?: boolean
}[] = [
  {
    key: "practicePublished",
    label: "New Practices",
    description: "When a coach publishes a team practice",
    athletesOnly: true,
  },
  {
    key: "meetRosterInfo",
    label: "Meet Info & Results",
    description: "When sheets, results, or other info is posted for a meet you're on",
    athletesOnly: true,
  },
  {
    key: "relayLineups",
    label: "Relay Lineups",
    description: "When a relay you're on is published or changed, or you're taken off one",
    athletesOnly: true,
  },
  {
    key: "nationalCuts",
    label: "National Cuts",
    description: "When you get a new Nationals cut",
    athletesOnly: true,
  },
  {
    key: "teamRecords",
    label: "Team Records",
    description: "When anyone sets a team record",
  },
  {
    key: "practiceComments",
    label: "Practice Comments",
    description: "When someone comments on your practice or replies to you",
    athleteDescription: "When someone replies to your comment",
  },
  {
    key: "profileChanges",
    label: "Athlete Requests",
    description: "When an athlete requests a times import",
    staffOnly: true,
  },
]

/** Stored preferences (any JSON) with every key filled in; unknown keys are ignored. */
export function parseNotificationPreferences(raw: unknown): NotificationPreferences {
  const prefs = { ...DEFAULT_NOTIFICATION_PREFERENCES }
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) return prefs
  const obj = raw as Record<string, unknown>
  for (const key of NOTIFICATION_PREFERENCE_KEYS) {
    if (typeof obj[key] === "boolean") prefs[key] = obj[key] as boolean
  }
  return prefs
}

export function mergeNotificationPreferences(
  current: unknown,
  patch: Partial<NotificationPreferences>
): NotificationPreferences {
  const prefs = parseNotificationPreferences(current)
  for (const key of NOTIFICATION_PREFERENCE_KEYS) {
    if (typeof patch[key] === "boolean") prefs[key] = patch[key]
  }
  return prefs
}

/**
 * Compact date range with no redundant month/year repetition: "Sep 4–24, 2026" when
 * both ends share a month, "Aug 31–Sep 1, 2026" when they share only a year, and the
 * full "Dec 30, 2025 – Jan 2, 2026" only when the year actually differs.
 */
export function formatCompactDateRange(start: Date, end: Date, timeZone: string): string {
  const monthDay = (d: Date) => d.toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone })
  const full = (d: Date) => d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric", timeZone })
  const year = (d: Date) => d.toLocaleDateString(undefined, { year: "numeric", timeZone })
  const month = (d: Date) => d.toLocaleDateString(undefined, { month: "short", timeZone })
  const day = (d: Date) => d.toLocaleDateString(undefined, { day: "numeric", timeZone })

  if (full(start) === full(end)) return full(start)
  const sameYear = year(start) === year(end)
  const sameMonth = sameYear && month(start) === month(end)
  if (sameMonth) return `${month(start)} ${day(start)}–${day(end)}, ${year(start)}`
  if (sameYear) return `${monthDay(start)}–${monthDay(end)}, ${year(start)}`
  return `${full(start)} – ${full(end)}`
}

export function formatMeetDateRange(
  startDate: string | Date,
  endDate: string | Date | null | undefined,
  timeZone: string
): string {
  const start = new Date(startDate)
  const end = endDate ? new Date(endDate) : null
  if (!end) {
    return start.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric", timeZone })
  }
  return formatCompactDateRange(start, end, timeZone)
}

/**
 * Full, unabbreviated date range for hover/tap detail — never compacted, e.g.
 * "August 21, 2026 – August 24, 2026" (or just "August 21, 2026" for a single day).
 * The visible page text uses the compact `formatCompactDateRange`/`formatMeetDateRange`
 * above; hover detail should always spell out both ends in full.
 */
export function formatFullDateRange(start: Date, end: Date, timeZone: string): string {
  const full = (d: Date) => d.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric", timeZone })
  if (full(start) === full(end)) return full(start)
  return `${full(start)} – ${full(end)}`
}

export function formatMeetDateRangeFull(
  startDate: string | Date,
  endDate: string | Date | null | undefined,
  timeZone: string
): string {
  const start = new Date(startDate)
  const end = endDate ? new Date(endDate) : null
  if (!end) {
    return start.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric", timeZone })
  }
  return formatFullDateRange(start, end, timeZone)
}

/**
 * Display form of a stored season label: "2025-2026" → "2025–2026". The hyphenated
 * form stays the stored/URL value; only rendered text uses the en dash.
 */
export function formatSeasonLabel(season: string): string {
  return season.replace(/^(\d{4})-(\d{4})$/, "$1–$2")
}

/** "2027 Nationals Events & Qualifiers" for the 2026-2027 season: Nationals is always in the season's second calendar year. */
export function nationalsQualifiersTitle(season: string): string {
  const year = /^\d{4}-(\d{4})$/.exec(season)?.[1]
  return year ? `${year} Nationals Events & Qualifiers` : "Nationals Events & Qualifiers"
}

/** "2027 Nationals Events & Qualifiers - Georgia Tech Swim Club.pdf" */
export function nationalsQualifiersPdfFilename(season: string): string {
  return meetFileName(nationalsQualifiersTitle(season), "Georgia Tech Swim Club", "pdf")
}

/** "2026–2027 Roster", or "Roster" across every season. */
export function rosterPdfTitle(season: string | null): string {
  return season ? `${formatSeasonLabel(season)} Roster` : "Roster"
}

/** "2026–2027 Roster - Georgia Tech Swim Club.pdf" */
export function rosterPdfFilename(season: string | null): string {
  return meetFileName(rosterPdfTitle(season), "Georgia Tech Swim Club", "pdf")
}

/** "2026–2027 Roster - Georgia Tech Swim Club.csv" */
export function rosterCsvFilename(season: string | null): string {
  return meetFileName(rosterPdfTitle(season), "Georgia Tech Swim Club", "csv")
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** "Oct 2026" for a calendar date (a swim's date), read in UTC so it never shifts a day. */
export function formatMonthYear(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  return `${SHORT_MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`
}

/** "August 17, 2026" for an instant, formatted in `timeZone`. */
export function formatFullDate(value: string | Date, timeZone: string): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  return date.toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone,
  })
}

export function formatClockTime(value: string | Date): string {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return ""
    return formatClockTime(`${String(value.getHours()).padStart(2, "0")}:${String(value.getMinutes()).padStart(2, "0")}`)
  }
  const match = value.trim().match(/^(\d{1,2}):(\d{2})$/)
  if (!match) return value
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour > 23 || minute > 59) return value
  const period = hour >= 12 ? "PM" : "AM"
  const hour12 = hour % 12 || 12
  return `${hour12}:${String(minute).padStart(2, "0")} ${period}`
}

/** "07:30–09:00 PM" when both share AM/PM; otherwise "07:30 AM–12:00 PM". */
export function formatClockTimeRange(
  start: string | Date,
  end: string | Date
): string {
  const startText = formatClockTime(start)
  const endText = formatClockTime(end)
  if (!startText || !endText) return [startText, endText].filter(Boolean).join("–")
  const periodRe = /\s(AM|PM)$/
  const startPeriod = startText.match(periodRe)?.[1]
  const endPeriod = endText.match(periodRe)?.[1]
  if (startPeriod && endPeriod && startPeriod === endPeriod) {
    return `${startText.replace(periodRe, "")}–${endText}`
  }
  return `${startText}–${endText}`
}

export function formatDateTime(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  return `${date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  })}, ${formatClockTime(date)}`
}

/** "YYYY-MM-DD" for the calendar day an instant falls on in the runtime's local zone. */
export function localDayKey(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

/** "YYYY-MM-DD" for a date-only value stored at UTC midnight (Practice.date, Meet.startDate, swim dates). */
export function utcDayKey(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value)
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, "0")
  const day = String(date.getUTCDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

/**
 * "Yesterday" | "Today" | "Tomorrow" when `dayKey` is within a day of `todayKey`,
 * otherwise null so the caller falls back to its own absolute format. Both args are
 * plain "YYYY-MM-DD" keys, so the diff is pure calendar math with no zone ambiguity.
 * An empty `todayKey` (the SSR case, before the viewer's clock is known) returns null.
 */
export function relativeDayLabel(dayKey: string, todayKey: string): string | null {
  if (!todayKey) return null
  if (dayKey === todayKey) return "Today"
  const today = new Date(`${todayKey}T00:00:00Z`)
  const day = new Date(`${dayKey}T00:00:00Z`)
  if (Number.isNaN(today.getTime()) || Number.isNaN(day.getTime())) return null
  const diffDays = Math.round((day.getTime() - today.getTime()) / (24 * 60 * 60 * 1000))
  if (diffDays === 1) return "Tomorrow"
  if (diffDays === -1) return "Yesterday"
  return null
}

/** Relative label for a scheduled-event instant (Practice/Meet startsAt), evaluated in its own zone. */
export function relativeEventDayLabel(value: Date | string, timeZone: string, todayKey: string): string | null {
  return relativeDayLabel(zonedDayKey(value, timeZone), todayKey)
}

/** Relative label for a true instant (createdAt/closeAt/recordedAt), rendered in the local zone. */
export function relativeInstantDayLabel(value: Date | string, todayKey: string): string | null {
  return relativeDayLabel(localDayKey(value), todayKey)
}

/**
 * "Today", "Yesterday", "3 days ago", "2 weeks ago", "5 months ago", "1 year ago" for
 * the calendar days between an instant (in the local zone) and `todayKey`. Returns null
 * for an empty `todayKey` (the SSR case, like relativeDayLabel).
 */
export function daysAgoLabel(value: Date | string, todayKey: string): string | null {
  if (!todayKey) return null
  const day = new Date(`${localDayKey(value)}T00:00:00Z`)
  const today = new Date(`${todayKey}T00:00:00Z`)
  if (Number.isNaN(day.getTime()) || Number.isNaN(today.getTime())) return null
  const days = Math.max(0, Math.round((today.getTime() - day.getTime()) / (24 * 60 * 60 * 1000)))
  if (days === 0) return "Today"
  if (days === 1) return "Yesterday"
  const ago = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"} ago`
  if (days < 7) return ago(days, "day")
  if (days < 30) return ago(Math.floor(days / 7), "week")
  if (days < 365) return ago(Math.floor(days / 30), "month")
  return ago(Math.floor(days / 365), "year")
}

type AthleteNameParts = {
  firstName: string
  lastName: string
  preferredName?: string | null
}

function preferredFirstName(athlete: AthleteNameParts): string | null {
  return athlete.preferredName?.trim() || null
}

/** Legal name with the preferred name in parentheses: "Bradley (Brad) Bohannan". */
export function athleteDisplayName(athlete: AthleteNameParts): string {
  const preferred = preferredFirstName(athlete)
  if (preferred) return `${athlete.firstName} (${preferred}) ${athlete.lastName}`
  return `${athlete.firstName} ${athlete.lastName}`
}

/**
 * Format an athlete for everyday, non-roster display. When an athlete has a
 * preferred name, use it in place of their legal first name; otherwise fall
 * back to the legal name. Roster and athlete-profile views should continue to
 * use athleteDisplayName so they retain legal-name visibility.
 */
export function athletePreferredName(athlete: AthleteNameParts): string {
  return `${preferredFirstName(athlete) ?? athlete.firstName} ${athlete.lastName}`.trim()
}

/**
 * Last-name-first with the preferred name in parentheses, for the meet roster summary:
 * "Baumann, Matthew (Matt)". No parentheses when there's no preferred name or it's the
 * same as the first name.
 */
export function athleteRosterNameLastFirst(athlete: AthleteNameParts): string {
  const preferred = preferredFirstName(athlete)
  const base = `${athlete.lastName}, ${athlete.firstName}`
  if (!preferred || preferred.toLowerCase() === athlete.firstName.trim().toLowerCase()) return base
  return `${base} (${preferred})`
}

/** "Women" / "Men" / "Mixed" for a gender code (F / M / X), or null when unknown. */
export function eventGenderWord(gender: string | null | undefined): string | null {
  if (gender === "F") return "Women"
  if (gender === "M") return "Men"
  if (gender === "X") return "Mixed"
  return null
}

/** Neighboring events that share a name: "200 Free" for Women then Men. */
export type EventNameGroup = {
  /** Index of the group's first title. */
  start: number
  event: string
  /** One per title in the group, null where the title names no gender. */
  genders: (string | null)[]
}

/**
 * Pair each women's event with the men's (or mixed) one right beside it, from titles in listed order
 * ("Women 200 Free", "Men 200 Free"), so a list can name the event once. Others stand alone.
 */
export function groupEventTitles(titles: readonly string[]): EventNameGroup[] {
  const groups: EventNameGroup[] = []
  titles.forEach((title, index) => {
    const match = /^(Women|Men|Mixed) (.+)$/.exec(title)
    const gender = match?.[1] ?? null
    const event = match?.[2] ?? title
    const last = groups.at(-1)
    if (gender && last?.genders.length === 1 && last.genders[0] && last.genders[0] !== gender && last.event === event) {
      last.genders.push(gender)
    } else {
      groups.push({ start: index, event, genders: [gender] })
    }
  })
  return groups
}

/** Split an athleteRosterNameLastFirst name back into the name and its preferred name, for styling. */
export function splitRosterName(name: string): { name: string; preferred: string | null } {
  // Only "Last, First (Preferred)" — not other parentheticals like a relay's "A (P)".
  const match = /^([^,()]+, [^()]*\S) \(([^()]+)\)$/.exec(name)
  return match ? { name: match[1], preferred: match[2] } : { name, preferred: null }
}

/** "Last, First (Preferred)" → "Last, Preferred": the preferred name in place of the legal first name. */
export function rosterNamePreferred(name: string): string {
  const { name: base, preferred } = splitRosterName(name)
  if (!preferred) return name
  return `${base.slice(0, base.indexOf(", "))}, ${preferred}`
}

/** "Last, First" → "First Last"; other names come back unchanged. */
export function rosterNameFirstLast(name: string): string {
  const comma = name.indexOf(", ")
  if (comma < 0) return name
  const last = name.slice(0, comma).trim()
  const first = name.slice(comma + 2).trim()
  if (!last || !first) return name
  return `${first} ${last}`
}

/** Format a preferred athlete name in last-name-first order for compact lists. */
export function athletePreferredNameLastFirst(athlete: AthleteNameParts): string {
  return `${athlete.lastName}, ${preferredFirstName(athlete) ?? athlete.firstName}`
}

/** Return initials matching the athlete's preferred display name. */
export function athletePreferredInitials(athlete: AthleteNameParts): string {
  const first = preferredFirstName(athlete) ?? athlete.firstName
  return `${first[0] ?? ""}${athlete.lastName[0] ?? ""}`
}

/** Both initials for an avatar, from "First Last" or "Last, First" (else the email, else "?"). */
export function initialsFromName(name?: string | null, email?: string | null): string {
  const parts = rosterNameFirstLast((name ?? "").trim()).split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
  const [only = (email ?? "").split("@")[0]] = parts
  return (only.slice(0, 2) || "?").toUpperCase()
}
/**
 * How every meet and practice file downloads: "Psych Sheet - 2026 CCS Southern Regionals.pdf".
 * Characters a filename can't hold are dropped; without `ext` it's just the name.
 */
export function meetFileName(label: string, meetName: string, ext?: string): string {
  const name = [label, meetName]
    .map((part) => part.replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" - ")
  return ext ? `${name || "file"}.${ext}` : name
}

/**
 * A `Content-Disposition` attachment header for `filename`, with an ASCII fallback for clients
 * that don't read the UTF-8 `filename*`.
 */
export function attachmentDisposition(filename: string): string {
  const ascii = filename
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^\x20-\x7e]|["\\]/g, "")
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`
}

/** Convert milliseconds to "1:23.45" or "58.32". */
export function formatTime(ms: number): string {
  const totalSeconds = ms / 1000
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = (totalSeconds % 60).toFixed(2).padStart(5, "0")
  return minutes > 0 ? `${minutes}:${seconds}` : `${seconds}`
}

/** A finals alternate's place in line: "1st Alternate", or "Alternate" when it's unknown. */
export function alternateLabel(alternateNumber: number | null | undefined): string {
  if (alternateNumber == null || alternateNumber < 1) return "Alternate"
  const mod100 = alternateNumber % 100
  const mod10 = alternateNumber % 10
  const suffix =
    mod100 >= 11 && mod100 <= 13 ? "th" : mod10 === 1 ? "st" : mod10 === 2 ? "nd" : mod10 === 3 ? "rd" : "th"
  return `${alternateNumber}${suffix} Alternate`
}

/** "1:23.45" or "58.32" in milliseconds (NaN when it isn't a time, like "NT"). */
function timeMs(input: string): number {
  const parts = input.trim().split(":")
  return (parts.length === 2 ? parseInt(parts[0]) * 60 + parseFloat(parts[1]) : parseFloat(parts[0])) * 1000
}

/** Signed delta vs seed — negative is a drop (faster), positive is slower. */
export function formatSeedTimeDelta(seed: string, result: string): string | null {
  const seedMs = timeMs(seed)
  const resultMs = timeMs(result)
  if (!Number.isFinite(seedMs) || !Number.isFinite(resultMs) || seedMs <= 0 || resultMs <= 0) {
    return null
  }
  const deltaMs = resultMs - seedMs
  if (deltaMs === 0) return null

  const sign = deltaMs < 0 ? "-" : "+"
  const absSec = Math.abs(deltaMs) / 1000
  if (absSec < 60) return `${sign}${absSec.toFixed(2)}`
  const minutes = Math.floor(absSec / 60)
  const seconds = (absSec % 60).toFixed(2).padStart(5, "0")
  return `${sign}${minutes}:${seconds}`
}
