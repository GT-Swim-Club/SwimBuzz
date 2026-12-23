import {
  DEFAULT_TIME_ZONE,
  isHtmlEmpty,
  PRIVATE_PRACTICES_ENABLED,
  nextPrivatePracticeSlot,
  utcToZonedParts,
  zonedDayKey,
  type PracticeVisibility,
} from "@swimbuzz/shared"
import type { UpdatePracticeBody } from "@swimbuzz/api"

/**
 * The mobile practice editor's form, mirroring web's PracticeFormState in PracticeEditor.tsx so
 * both clients send the same body to POST/PATCH /api/practices (a full replace, sets included).
 */

export type Course = "SCY" | "LCM" | "SCM"

export type SetForm = {
  /** Stable React key; the server id once saved. */
  key: string
  id?: string
  title: string
  /** HTML from the rich text editor (same as web's TipTap output). */
  content: string
  /** Digits only, as typed. */
  distance: string
  /** False sits this set beside the previous one, in the same row (web's side-by-side sets). */
  startsNewRow: boolean
}

export type PracticeForm = {
  title: string
  date: string
  startTime: string
  endTime: string
  timeZone: string
  location: string
  course: Course
  focus: string
  tags: string[]
  published: boolean
  visibility: PracticeVisibility
  sets: SetForm[]
}

export const TEAM_START_TIME = "19:30"
export const TEAM_END_TIME = "21:00"
const DEFAULT_LOCATION = "CRC Comp Pool"

export function newSetKey() {
  return "set-" + Math.random().toString(36).slice(2, 10)
}

export function emptySet(): SetForm {
  return { key: newSetKey(), title: "", content: "", distance: "", startsNewRow: true }
}

/** Web's emptyPractice: today, the team slot, Eastern time, CRC, one blank set. */
export function emptyPracticeForm(isStaff: boolean): PracticeForm {
  const timeZone = DEFAULT_TIME_ZONE
  const isPrivate = !isStaff && PRIVATE_PRACTICES_ENABLED
  const slot = isPrivate
    ? nextPrivatePracticeSlot(timeZone)
    : { startTime: TEAM_START_TIME, endTime: TEAM_END_TIME }
  return {
    title: "",
    date: zonedDayKey(new Date(), timeZone),
    ...slot,
    timeZone,
    location: DEFAULT_LOCATION,
    course: "SCY",
    focus: "",
    tags: [],
    published: false,
    visibility: isPrivate ? "PRIVATE" : "TEAM",
    sets: [emptySet()],
  }
}

function clockOf(iso: unknown, timeZone: string): string {
  if (!iso) return ""
  const parts = utcToZonedParts(new Date(String(iso)), timeZone)
  return `${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}`
}

type LoadedSet = {
  id: string
  order: number
  startsNewRow?: boolean | null
  title?: string | null
  content?: string | null
  distance?: number | null
}

/** A practice from GET /api/practices/[id] as editor form state. */
export function practiceToForm(practice: Record<string, unknown>): PracticeForm {
  const timeZone = String(practice.timeZone ?? DEFAULT_TIME_ZONE)
  const sets = (Array.isArray(practice.sets) ? (practice.sets as LoadedSet[]) : [])
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((set, index) => ({
      key: set.id,
      id: set.id,
      title: set.title ?? "",
      content: set.content ?? "",
      distance: set.distance != null ? String(set.distance) : "",
      startsNewRow: index === 0 || set.startsNewRow !== false,
    }))
  return {
    title: String(practice.title ?? ""),
    date: practice.startsAt ? zonedDayKey(new Date(String(practice.startsAt)), timeZone) : "",
    startTime: clockOf(practice.startsAt, timeZone),
    endTime: clockOf(practice.endsAt, timeZone),
    timeZone,
    location: String(practice.location ?? ""),
    course: (practice.course as Course | undefined) ?? "SCY",
    focus: practice.focus ? String(practice.focus) : "",
    tags: Array.isArray(practice.tags) ? (practice.tags as string[]) : [],
    published: Boolean(practice.published),
    visibility: practice.visibility === "PRIVATE" ? "PRIVATE" : "TEAM",
    sets: sets.length ? sets : [emptySet()],
  }
}

/** Web's isPracticeSaveable: the server needs a date, both times and a location. */
export function isPracticeSaveable(form: PracticeForm) {
  return Boolean(
    form.date.trim() && form.startTime.trim() && form.endTime.trim() && form.location.trim()
  )
}

/**
 * Whether a new practice still holds only what it opened with. Stray spaces and the empty
 * paragraph the rich text editor leaves behind don't count as putting something in it.
 */
export function isUntouchedForm(form: PracticeForm, initial: PracticeForm) {
  const essence = (f: PracticeForm) =>
    JSON.stringify({
      ...f,
      title: f.title.trim(),
      focus: isHtmlEmpty(f.focus) ? "" : f.focus,
      sets: f.sets.map((set) => ({
        ...set,
        key: "",
        title: set.title.trim(),
        content: isHtmlEmpty(set.content) ? "" : set.content,
      })),
    })
  return essence(form) === essence(initial)
}

export function clockToMinutes(value: string): number | null {
  const match = /^(\d{2}):(\d{2})/.exec(value)
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

export function minutesToClock(total: number): string {
  const clamped = Math.max(0, Math.min(total, 23 * 60 + 59))
  return `${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`
}

/** Keeps the end time if it's still after the new start; otherwise moves it to 90 minutes later. */
export function withStartTime(form: PracticeForm, startTime: string): PracticeForm {
  const nextStart = clockToMinutes(startTime)
  const end = clockToMinutes(form.endTime)
  if (nextStart == null || (end != null && end > nextStart)) return { ...form, startTime }
  return { ...form, startTime, endTime: minutesToClock(nextStart + 90) }
}

/** Web's withVisibilityTimes: swap only untouched default slots when switching Team/Private. */
export function withVisibility(form: PracticeForm, visibility: PracticeVisibility): PracticeForm {
  const privateSlot = nextPrivatePracticeSlot(form.timeZone)
  const isTeamDefault = form.startTime === TEAM_START_TIME && form.endTime === TEAM_END_TIME
  const isPrivateDefault =
    (!form.startTime && !form.endTime) ||
    (form.startTime === privateSlot.startTime && form.endTime === privateSlot.endTime)
  if (visibility === "PRIVATE") {
    return { ...form, visibility, published: false, ...(isTeamDefault ? privateSlot : {}) }
  }
  return {
    ...form,
    visibility,
    ...(isPrivateDefault ? { startTime: TEAM_START_TIME, endTime: TEAM_END_TIME } : {}),
  }
}

export function totalDistance(form: Pick<PracticeForm, "sets">) {
  return form.sets.reduce((sum, set) => sum + (Number.parseInt(set.distance, 10) || 0), 0)
}

/** The request body for POST/PATCH (full replace). */
export function formToBody(form: PracticeForm, published: boolean): UpdatePracticeBody {
  return {
    title: form.title.trim(),
    date: form.date,
    startTime: form.startTime,
    endTime: form.endTime,
    timeZone: form.timeZone,
    location: form.location.trim(),
    course: form.course,
    focus: form.focus.trim() ? form.focus : null,
    tags: form.tags,
    published: form.visibility === "PRIVATE" ? false : published,
    visibility: form.visibility,
    sets: form.sets.map((set, index) => ({
      ...(set.id ? { id: set.id } : {}),
      order: index,
      startsNewRow: index === 0 || set.startsNewRow,
      title: set.title.trim() || null,
      content: set.content,
      distance: set.distance.trim() ? Number.parseInt(set.distance, 10) : null,
    })),
  }
}

/** After a save, adopt the server's set ids (matched by position) so later saves update in place. */
export function withSavedSetIds(form: PracticeForm, saved: Record<string, unknown>): PracticeForm {
  const savedSets = (Array.isArray(saved.sets) ? (saved.sets as LoadedSet[]) : [])
    .slice()
    .sort((a, b) => a.order - b.order)
  if (savedSets.length !== form.sets.length) return form
  let changed = false
  const sets = form.sets.map((set, index) => {
    const id = savedSets[index]?.id
    if (!id || set.id === id) return set
    changed = true
    return { ...set, id }
  })
  return changed ? { ...form, sets } : form
}

/**
 * Removes a set. Like web, if it led a row, the next set (if it was beside it) leads the row now.
 */
export function removeSetAt(sets: SetForm[], index: number): SetForm[] {
  const next = sets.slice()
  const [removed] = next.splice(index, 1)
  if (removed && removed.startsNewRow && next[index] && !next[index].startsNewRow) {
    next[index] = { ...next[index], startsNewRow: true }
  }
  if (next[0] && !next[0].startsNewRow) next[0] = { ...next[0], startsNewRow: true }
  return next.length ? next : [emptySet()]
}

/** Moves a set up or down one place; it lands on its own row (join it again from its menu). */
export function moveSet(sets: SetForm[], index: number, delta: -1 | 1): SetForm[] {
  const target = index + delta
  if (target < 0 || target >= sets.length) return sets
  const moving = sets[index]
  const without = removeSetAt(sets, index)
  without.splice(target, 0, { ...moving, startsNewRow: true })
  if (without[0]) without[0] = { ...without[0], startsNewRow: true }
  return without
}
