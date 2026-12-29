import type {
  AthleteClearanceResponse,
  AthleteClearanceStatus,
  AthleteSummary,
  AuthTokens,
  ClearanceListResponse,
  IntrasquadCommand,
  IntrasquadSettings,
  IntrasquadEntryInput,
  IntrasquadSignup,
  IntrasquadState,
  UpdateAthleteClearanceInput,
  MeetSummary,
  NotificationItem,
  NotificationPreferences,
  PracticeAttendanceResponse,
  PracticeCheckInInput,
  PracticeCheckInResponse,
  PracticeScope,
  PracticeSummary,
  PracticeVisibility,
  RecordGender,
  RosterCsvImportKind,
  RosterCsvImportResult,
  SetHeatLaneInput,
  SessionUser,
  TeamAllRecordHistoryResponse,
  TeamAllTopTimesResponse,
  TeamRecordHistoryResponse,
  TeamRecordsResponse,
  TeamTopTimesResponse,
  TopTimesMode,
} from "@swimbuzz/shared"
import type { IntrasquadTiming, TimerSave } from "@swimbuzz/shared/intrasquad"
import type { RelayResult } from "@swimbuzz/shared/relay-lineup"

export type DeletedItem = {
  id: string
  kind: "practice" | "meet"
  name: string
  startsAt: string
  deletedAt: string
  purgeAfter: string
  canRestore: boolean
  deleteSwimsOnPurge: boolean
  timeZone: string
  /** Meet-only display fields (null for practices) — lets the meets Trash render banner cards. */
  endsAt?: string | null
  location?: string | null
  school?: string | null
  bannerUrl?: string | null
  iconUrl?: string | null
}
export type RecentlyDeletedResponse = { items: DeletedItem[] }

export type ApiClientOptions = {
  /** Empty string or undefined → same-origin relative `/api/...` (web). */
  baseUrl?: string
  getAccessToken?: () => Promise<string | null> | string | null
  /**
   * Called once when a request comes back 401: get a fresh access token (mobile's expire hourly)
   * and resolve true to retry the request with it, or false when the session is truly over (then
   * `onUnauthorized` runs). A throw (e.g. offline) fails the request without signing out.
   */
  refreshAccessToken?: () => Promise<boolean>
  onUnauthorized?: () => void
}

/**
 * Wire shapes below mirror what the API routes actually read off the
 * request body (see `apps/web/src/lib/practice-input.ts` `buildPracticeData`
 * and `apps/web/src/lib/meet-input.ts` `buildMeetData`), NOT the
 * `PracticeSummary`/`MeetSummary` read shapes — the create/update routes
 * still take a plain-language `date` + `startTime`/`endTime` + `timeZone`
 * (practices) or `startDate`/`endDate` + `startTime` + `timeZone` (meets —
 * no `endTime`; a meet never has a real end time, only an optional end date)
 * and compose `startsAt`/`endsAt` server-side, rather than accepting an
 * instant directly.
 */

export type PracticeSetInput = {
  id?: string
  /** Ignored by the server (it renumbers by array position); kept for callers echoing sets back. */
  order?: number
  /** False joins this set onto the previous set's row (side by side on wide screens). */
  startsNewRow?: boolean
  title?: string | null
  content: string
  distance?: number | null
}

/** Header carrying the edit lock token on practice writes (web's PRACTICE_EDIT_LOCK_TOKEN_HEADER). */
export const PRACTICE_EDIT_LOCK_TOKEN_HEADER = "x-practice-edit-lock-token"

/** GET/POST/PATCH /api/practices/[id]/lock — web's PracticeEditLockInfo. */
export type PracticeEditLockInfo = {
  locked: boolean
  lockedByMe: boolean
  lockedBy: { id: string; name: string | null } | null
  expiresAt: string | null
  /** Present only for the session that holds the lock. */
  token?: string | null
  rev?: string
  /** Another session asked the holder to save and release. */
  yieldRequested?: boolean
}

type PracticeWriteFields = {
  title?: string
  /** Date string, e.g. "2026-08-21". */
  date?: string | null
  /** "HH:MM" (24h). */
  startTime?: string
  /** "HH:MM" (24h). */
  endTime?: string
  timeZone?: string
  location?: string
  course?: "SCY" | "LCM" | "SCM"
  focus?: string | null
  tags?: string[]
  /** Ignored for private practices, which are never published. */
  published?: boolean
  /**
   * Staff only: pick TEAM or PRIVATE (switchable while an unpublished draft). Athletes'
   * practices are always PRIVATE regardless of what's sent.
   */
  visibility?: PracticeVisibility
}

/** Both POST /api/practices and PATCH /api/practices/[id] require `sets` (full replace, not a partial diff). */
export type CreatePracticeBody = PracticeWriteFields & {
  sets: PracticeSetInput[]
}

export type UpdatePracticeBody = PracticeWriteFields & {
  sets: PracticeSetInput[]
}

export type HeatSheetLinkInput = {
  url: string
  name?: string
}

export type MeetPhotoLinkInput = {
  url: string
  name?: string
}

export type MeetPhotosInput =
  | MeetPhotoLinkInput[]
  | { links?: MeetPhotoLinkInput[]; previews?: string[] }
  | null

type MeetWriteFields = {
  name?: string
  /** Date string, e.g. "2026-08-21". */
  startDate?: string
  /** Date string, or null to clear. */
  endDate?: string | null
  /** "HH:MM" or "HH:MM:SS", or null to clear. */
  startTime?: string | null
  timeZone?: string
  course?: "SCY" | "LCM" | "SCM"
  /** e.g. "2025-2026". */
  season?: string
  teamCode?: string
  /** An intrasquad: its times are marked unofficial everywhere but its own pages. */
  unofficial?: boolean
  /** An intrasquad's setup; null turns it off. */
  intrasquad?: Partial<IntrasquadSettings> | null
  /** Mixed individual events are placed and scored for women and men separately. */
  scoreByGender?: boolean
  location?: string | null
  school?: string | null
  iconUrl?: string | null
  bannerUrl?: string | null
  packetUrl?: string | null
  psychSheetUrl?: string | null
  heatSheetUrl?: string | null
  heatSheetUrls?: HeatSheetLinkInput[] | null
  finalsHeatSheetUrls?: HeatSheetLinkInput[] | null
  entriesSheetUrl?: string | null
  resultsUrl?: string | null
  swimphoneUrl?: string | null
  liveStreamUrl?: string | null
  rideSignUpsUrl?: string | null
  roomsUrl?: string | null
  hotel?: string | null
  packingList?: string | null
  itinerary?: string | null
  photos?: MeetPhotosInput
  /** Points by place, as written ("20, 17, 16"); both empty clears the meet's scoring table. */
  scoringIndividual?: string
  scoringRelay?: string
}

export type CreateMeetBody = MeetWriteFields & {
  name: string
  startDate: string
}

/** PATCH /api/meets/[id] is a true partial update — only keys present are applied. */
export type UpdateMeetBody = MeetWriteFields & {
  /** Coach-confirmed roster-name -> athleteId mappings from sheet/packet import review. */
  nameMappings?: Record<string, string> | null
  rejectedNames?: string[] | null
  /** Opaque cached sheet-parse payload round-tripped from a prior response; shape owned by meet-sheet-resolve.ts. */
  cachedSheetParses?: unknown
}

export class ApiError extends Error {
  status: number
  body: unknown

  constructor(message: string, status: number, body: unknown) {
    super(message)
    this.name = "ApiError"
    this.body = body
    this.status = status
  }
}

/**
 * How long the sign-in calls wait before giving up. They answer in a second or
 * two, so a request still pending after this means the API is unreachable
 * (e.g. a dev build pointed at a stale LAN IP, where fetch can hang forever).
 * Not applied to other calls: imports and sheet parsing legitimately run for
 * minutes.
 */
const AUTH_TIMEOUT_MS = 20_000

type RequestOptions = RequestInit & {
  /**
   * Abort if no full response arrives in time. With this set, a timeout or a
   * failed connection throws an ApiError (status 0) with a readable message.
   */
  timeoutMs?: number
  /** Internal: no refresh-and-retry and no `onUnauthorized` on a 401 (the refresh call itself). */
  noAuthRetry?: boolean
}

export function createApiClient(options: ApiClientOptions = {}) {
  const base = (options.baseUrl ?? "").replace(/\/$/, "")

  async function request<T>(
    path: string,
    { timeoutMs, noAuthRetry, ...init }: RequestOptions = {},
    retried = false
  ): Promise<T> {
    const headers = new Headers(init.headers)
    // Multipart bodies set their own boundary Content-Type.
    const isFormData = typeof FormData !== "undefined" && init.body instanceof FormData
    if (!headers.has("Content-Type") && init.body && !isFormData) {
      headers.set("Content-Type", "application/json")
    }
    const token = await options.getAccessToken?.()
    if (token) headers.set("Authorization", `Bearer ${token}`)

    const controller = timeoutMs ? new AbortController() : null
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
    let res: Response
    let text: string
    try {
      res = await fetch(`${base}${path}`, {
        ...init,
        headers,
        signal: controller?.signal ?? init.signal,
      })
      text = await res.text()
    } catch (err) {
      // Timed out, or the connection failed outright ("Network request failed").
      if (controller) {
        throw new ApiError(
          "Couldn't reach SwimBuzz. Check your connection and try again.",
          0,
          null
        )
      }
      throw err
    } finally {
      if (timer) clearTimeout(timer)
    }
    let data: unknown = null
    if (text) {
      try {
        data = JSON.parse(text)
      } catch {
        data = text
      }
    }

    if (res.status === 401 && !noAuthRetry) {
      if (token && !retried && options.refreshAccessToken && (await options.refreshAccessToken())) {
        return request<T>(path, { timeoutMs, ...init }, true)
      }
      options.onUnauthorized?.()
    }
    if (!res.ok) {
      const msg =
        data && typeof data === "object" && "error" in data
          ? String((data as { error: unknown }).error)
          : `Request failed (${res.status})`
      throw new ApiError(msg, res.status, data)
    }
    return data as T
  }

  return {
    request,

    listRecentlyDeleted() {
      return request<RecentlyDeletedResponse>("/api/recently-deleted")
    },
    restoreDeleted(kind: "practice" | "meet", id: string) {
      return request<{ ok: true }>("/api/recently-deleted", { method: "POST", body: JSON.stringify({ kind, id }) })
    },
    purgeDeleted(kind: "practice" | "meet", id: string) {
      return request<{ ok: true }>("/api/recently-deleted", { method: "DELETE", body: JSON.stringify({ kind, id }) })
    },

    requestEmailCode(email: string) {
      return request<{ ok: true } | { error: string }>("/api/auth/email/request", {
        method: "POST",
        timeoutMs: AUTH_TIMEOUT_MS,
        body: JSON.stringify({ email }),
      })
    },

    mobileEmailLogin(email: string, code: string) {
      return request<AuthTokens>("/api/auth/mobile/email", {
        method: "POST",
        timeoutMs: AUTH_TIMEOUT_MS,
        body: JSON.stringify({ email, code }),
      })
    },

    /** Step 1 of coach/exec sign-in: verify the GT-email OTP, get a short-lived staff-link token for step 2. */
    staffVerify(email: string, code: string) {
      return request<{ staffLinkToken: string } | { error: string }>(
        "/api/auth/mobile/staff/verify",
        {
          method: "POST",
          timeoutMs: AUTH_TIMEOUT_MS,
          body: JSON.stringify({ email, code }),
        }
      )
    },

    /**
     * Athlete Google login has no staffLinkToken. Coach/exec sign-in (step 2)
     * passes the token from staffVerify(); the server links the Google
     * account to that roster user and rejects non-@gtswimclub.com addresses.
     */
    mobileGoogleLogin(idToken: string, staffLinkToken?: string) {
      return request<AuthTokens>("/api/auth/mobile/google", {
        method: "POST",
        timeoutMs: AUTH_TIMEOUT_MS,
        body: JSON.stringify({ idToken, staffLinkToken }),
      })
    },

    mobileRefresh(refreshToken: string) {
      return request<AuthTokens>("/api/auth/mobile/refresh", {
        method: "POST",
        body: JSON.stringify({ refreshToken }),
        noAuthRetry: true,
      })
    },

    me() {
      return request<{ user: SessionUser }>("/api/auth/mobile/me")
    },

    listMeets() {
      return request<MeetSummary[]>("/api/meets")
    },

    getMeet(id: string) {
      return request<MeetSummary & Record<string, unknown>>(`/api/meets/${id}`)
    },

    getMeetSignup(id: string) {
      return request<IntrasquadSignup>(`/api/meets/${id}/intrasquad/signup`)
    },

    /** Replaces the athlete's whole sign-up; no entries withdraws them. */
    saveMeetSignup(id: string, entries: IntrasquadEntryInput[]) {
      return request<IntrasquadSignup>(`/api/meets/${id}/intrasquad/signup`, {
        method: "PUT",
        body: JSON.stringify({ entries }),
      })
    },

    /** The whole intrasquad, for staff; with `version`, null unless it has moved on from that one. */
    getIntrasquad(id: string) {
      return request<IntrasquadState>(`/api/meets/${id}/intrasquad`)
    },

    pollIntrasquad(id: string, version: number) {
      return request<IntrasquadState | null>(`/api/meets/${id}/intrasquad?version=${version}`)
    },

    /** One staff command; answers with the whole meet as it now stands. */
    runIntrasquad(id: string, command: IntrasquadCommand) {
      return request<IntrasquadState>(`/api/meets/${id}/intrasquad`, { method: "POST", body: JSON.stringify(command) })
    },

    getIntrasquadTiming(id: string) {
      return request<IntrasquadTiming>(`/api/meets/${id}/intrasquad/timing`)
    },

    pollIntrasquadTiming(id: string, version: number) {
      return request<IntrasquadTiming | null>(`/api/meets/${id}/intrasquad/timing?version=${version}`)
    },

    saveIntrasquadTime(id: string, save: TimerSave) {
      return request<IntrasquadTiming>(`/api/meets/${id}/intrasquad/timing`, { method: "POST", body: JSON.stringify(save) })
    },

    createMeet(body: CreateMeetBody) {
      return request<MeetSummary>("/api/meets", {
        method: "POST",
        body: JSON.stringify(body),
      })
    },

    updateMeet(id: string, body: UpdateMeetBody) {
      return request<MeetSummary & Record<string, unknown>>(`/api/meets/${id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      })
    },

    deleteMeet(id: string, deleteSwims = false) {
      return request<{ ok: true }>(`/api/meets/${id}`, { method: "DELETE", body: JSON.stringify({ deleteMeet: true, deleteSwims }) })
    },

    listPracticeTags() {
      return request<Array<{ id: string; name: string }>>("/api/practice-tags")
    },

    createPracticeTag(name: string) {
      return request<{ id: string; name: string }>("/api/practice-tags", {
        method: "POST",
        body: JSON.stringify({ name }),
      })
    },

    deletePracticeTag(id: string) {
      return request<{ ok: true }>(`/api/practice-tags/${id}`, {
        method: "DELETE",
      })
    },

    listPractices(params?: { q?: string; tag?: string; scope?: PracticeScope }) {
      const sp = new URLSearchParams()
      if (params?.q) sp.set("q", params.q)
      if (params?.tag) sp.set("tag", params.tag)
      if (params?.scope && params.scope !== "all") sp.set("scope", params.scope)
      const qs = sp.toString()
      return request<PracticeSummary[]>(`/api/practices${qs ? `?${qs}` : ""}`)
    },

    getPractice(id: string) {
      return request<PracticeSummary & Record<string, unknown>>(
        `/api/practices/${id}`
      )
    },

    /** Who's checked in to a team practice; staff records carry `uncleared`. */
    getPracticeAttendance(practiceId: string) {
      return request<PracticeAttendanceResponse>(`/api/practices/${practiceId}/attendance`)
    },

    /** Staff: check an athlete in by id (by name) or by a scanned/typed GTID. */
    checkInPracticeAttendance(practiceId: string, input: PracticeCheckInInput) {
      return request<PracticeCheckInResponse>(`/api/practices/${practiceId}/attendance`, {
        method: "POST",
        body: JSON.stringify(input),
      })
    },

    /** Staff: remove an athlete's check-in. */
    removePracticeAttendance(practiceId: string, athleteId: string) {
      return request<{ ok: true }>(
        `/api/practices/${practiceId}/attendance?athleteId=${encodeURIComponent(athleteId)}`,
        { method: "DELETE" }
      )
    },

    createPractice(body: CreatePracticeBody) {
      return request<PracticeSummary>("/api/practices", {
        method: "POST",
        body: JSON.stringify(body),
      })
    },

    /** Full replace. Pass the edit lock token while holding the lock (the editor). */
    updatePractice(id: string, body: UpdatePracticeBody, lockToken?: string | null) {
      return request<PracticeSummary & Record<string, unknown>>(`/api/practices/${id}`, {
        method: "PATCH",
        headers: lockToken ? { [PRACTICE_EDIT_LOCK_TOKEN_HEADER]: lockToken } : undefined,
        body: JSON.stringify(body),
      })
    },

    deletePractice(id: string, lockToken?: string | null) {
      return request(`/api/practices/${id}`, {
        method: "DELETE",
        headers: lockToken ? { [PRACTICE_EDIT_LOCK_TOKEN_HEADER]: lockToken } : undefined,
      })
    },

    /** Copy as an unpublished draft dated today; `asPrivate` makes it the caller's private copy. */
    duplicatePractice(id: string, opts: { asPrivate?: boolean } = {}) {
      return request<{ id: string; slug: string | null }>(`/api/practices/${id}/duplicate`, {
        method: "POST",
        body: JSON.stringify({ asPrivate: opts.asPrivate === true }),
      })
    },

    getPracticeLock(id: string) {
      return request<PracticeEditLockInfo>(`/api/practices/${id}/lock`)
    },

    /** Start an edit session. 409 (ApiError.body.lock) when someone else holds it, unless `force`. */
    acquirePracticeLock(id: string, opts: { force?: boolean } = {}) {
      return request<PracticeEditLockInfo>(`/api/practices/${id}/lock`, {
        method: "POST",
        body: JSON.stringify({ force: opts.force === true }),
        // A forced takeover waits for the current editor to save and release (up to ~10s).
        timeoutMs: opts.force ? 20000 : undefined,
      })
    },

    heartbeatPracticeLock(id: string, token: string) {
      return request<PracticeEditLockInfo>(`/api/practices/${id}/lock`, {
        method: "PATCH",
        headers: { [PRACTICE_EDIT_LOCK_TOKEN_HEADER]: token },
        body: JSON.stringify({ token }),
      })
    },

    releasePracticeLock(id: string, token: string) {
      return request<{ ok: true }>(`/api/practices/${id}/lock`, {
        method: "DELETE",
        headers: { [PRACTICE_EDIT_LOCK_TOKEN_HEADER]: token },
      })
    },

    /**
     * Select mode's bulk delete. Practices the caller can't edit, or that someone is
     * editing, come back in `skipped` instead of failing the whole request.
     */
    deletePractices(ids: string[]) {
      return request<{ deletedIds: string[]; skipped: Array<{ id: string; reason: string }> }>(
        "/api/practices/delete",
        { method: "POST", body: JSON.stringify({ ids }) }
      )
    },

    postPracticeComment(practiceId: string, body: string, parentId?: string) {
      return request(`/api/practices/${practiceId}/comments`, {
        method: "POST",
        body: JSON.stringify({ body, parentId }),
      })
    },

    editComment(id: string, body: string) {
      return request(`/api/comments/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ body }),
      })
    },

    deleteComment(id: string) {
      return request(`/api/comments/${id}`, { method: "DELETE" })
    },

    listAthletes() {
      return request<AthleteSummary[]>("/api/athletes")
    },

    getAthlete(id: string) {
      return request<AthleteSummary & Record<string, unknown>>(
        `/api/athletes/${id}`
      )
    },

    createAthlete(body: Record<string, unknown>) {
      return request("/api/athletes", {
        method: "POST",
        body: JSON.stringify(body),
      })
    },

    updateAthlete(id: string, body: Record<string, unknown>) {
      return request(`/api/athletes/${id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      })
    },

    deleteAthlete(id: string) {
      return request(`/api/athletes/${id}`, { method: "DELETE" })
    },

    /** Take an athlete off seasons' rosters (at least one must stay); returns the seasons left. */
    removeAthleteSeasons(id: string, seasons: string[]) {
      return request<{ seasons: string[] }>(`/api/athletes/${id}/seasons`, {
        method: "PATCH",
        body: JSON.stringify({ remove: seasons }),
      })
    },

    /** Physical & concussion clearance (one-and-done) — staff or the athlete themself. */
    getAthleteClearance(id: string) {
      return request<AthleteClearanceResponse>(`/api/athletes/${id}/clearance`)
    },

    /** Staff: correct one athlete's clearance by hand. */
    updateAthleteClearance(id: string, input: UpdateAthleteClearanceInput) {
      return request<{ clearance: AthleteClearanceStatus }>(`/api/athletes/${id}/clearance`, {
        method: "PUT",
        body: JSON.stringify(input),
      })
    },

    /** Staff: a season's roster with each athlete's clearance (not per season). */
    listClearance(season: string) {
      return request<ClearanceListResponse>(`/api/clearance?season=${encodeURIComponent(season)}`)
    },

    /**
     * Staff: one of the roster "+" menu's CSV imports. `form` holds `file`, and on the re-run after
     * pairing names `nameMappings`, `rejectedNames` (JSON) and `paired`.
     */
    importRosterCsv(kind: RosterCsvImportKind, season: string, form: FormData) {
      const sp = new URLSearchParams({ season })
      if (kind !== "ccs") sp.set("kind", kind)
      return request<RosterCsvImportResult>(
        `${kind === "ccs" ? "/api/roster/ccs-import" : "/api/clearance/import"}?${sp}`,
        { method: "POST", body: form }
      )
    },

    requestTimesImport(athleteId: string) {
      return request(`/api/athletes/${athleteId}/request-times-import`, {
        method: "POST",
      })
    },

    createSwim(body: Record<string, unknown>) {
      return request("/api/swims", {
        method: "POST",
        body: JSON.stringify(body),
      })
    },

    deleteSwim(id: string) {
      return request(`/api/swims/${id}`, { method: "DELETE" })
    },

    getQualifiers(params: { season: string; course?: string; gender?: "M" | "F" }) {
      const sp = new URLSearchParams({ season: params.season })
      if (params.course) sp.set("course", params.course)
      if (params.gender) sp.set("gender", params.gender)
      return request<{
        set: Record<string, unknown> | null
        qualifiers?: Array<Record<string, unknown>>
        qualifierCount?: number
        standards?: Array<{ event: string; women: string; men: string }>
        /** Courses this season has standards in. */
        courses?: string[]
        /** The signed-in user's athlete, when they have one. */
        viewerAthleteId?: string | null
        /** The year of last season's Nationals each swim's `lastNationalsPlace` ranks against. */
        lastNationalsYear?: number | null
      }>(`/api/qualifiers?${sp}`)
    },

    getRecords() {
      return request<TeamRecordsResponse>("/api/records")
    },

    getRecordHistory(gender: RecordGender, event: string) {
      const sp = new URLSearchParams({ gender, event })
      return request<TeamRecordHistoryResponse>(`/api/records/history?${sp}`)
    },

    /** Every record event's history (SCY) for women or men, the mixed relay included; newest first. */
    getAllRecordHistory(gender: "F" | "M") {
      const sp = new URLSearchParams({ gender })
      return request<TeamAllRecordHistoryResponse>(`/api/records/history/all?${sp}`)
    },

    /** An event's top 10 (SCY): performers (each swimmer's best) or performances; relays are performances only. */
    getRecordTopTimes(gender: RecordGender, event: string, mode: TopTimesMode) {
      const sp = new URLSearchParams({ gender, event, mode })
      return request<TeamTopTimesResponse>(`/api/records/top?${sp}`)
    },

    /** Every record event's top 10 (SCY) for women or men, the mixed relay included. */
    getAllRecordTopTimes(gender: "F" | "M", mode: TopTimesMode) {
      const sp = new URLSearchParams({ gender, mode })
      return request<TeamAllTopTimesResponse>(`/api/records/top/all?${sp}`)
    },

    listNotifications() {
      return request<{ notifications: NotificationItem[] }>("/api/notifications")
    },

    markNotificationRead(id: string) {
      return request<{ ok: true }>("/api/notifications", {
        method: "PATCH",
        body: JSON.stringify({ id }),
      })
    },

    markAllNotificationsRead() {
      return request<{ ok: true }>("/api/notifications", {
        method: "PATCH",
        body: JSON.stringify({ all: true }),
      })
    },

    /** The list was opened: clears the badge; items stay unread until tapped. */
    markNotificationsSeen() {
      return request<{ ok: true }>("/api/notifications", {
        method: "PATCH",
        body: JSON.stringify({ seen: true }),
      })
    },

    getViewPreference() {
      return request<{
        defaultView: "gallery" | "list"
        defaultPracticesView: "week" | "month" | "list"
      }>("/api/user/view-preference")
    },

    updateViewPreference(body: {
      defaultView?: "gallery" | "list"
      defaultPracticesView?: "week" | "month" | "list"
    }) {
      return request<{
        success: true
        defaultView: "gallery" | "list"
        defaultPracticesView: "week" | "month" | "list"
      }>("/api/user/view-preference", {
        method: "PATCH",
        body: JSON.stringify(body),
      })
    },

    /** Multipart body with a `file` field: a square JPEG/PNG/WebP, 256 KB at most. */
    uploadProfileAvatar(form: FormData) {
      return request<{ image: string | null }>("/api/profile/avatar", {
        method: "POST",
        body: form,
      })
    },

    removeProfileAvatar() {
      return request<{ image: null }>("/api/profile/avatar", { method: "DELETE" })
    },

    getNotificationPreferences() {
      return request<{ preferences: NotificationPreferences }>(
        "/api/notifications/preferences"
      )
    },

    updateNotificationPreferences(preferences: Partial<NotificationPreferences>) {
      return request<{ preferences: NotificationPreferences }>(
        "/api/notifications/preferences",
        {
          method: "PATCH",
          body: JSON.stringify(preferences),
        }
      )
    },

    registerPushToken(input: {
      token: string
      platform: "ios" | "android"
      deviceId?: string
    }) {
      return request<{ ok: true }>("/api/devices/push-token", {
        method: "POST",
        body: JSON.stringify(input),
      })
    },

    removePushToken(token: string) {
      return request<{ ok: true }>("/api/devices/push-token", {
        method: "DELETE",
        body: JSON.stringify({ token }),
      })
    },

    listSeasons() {
      return request<string[]>("/api/seasons")
    },

    syncTimes(input: {
      season: string
      athleteIds: string[]
      gender?: "M" | "F" | "all"
    }) {
      return (async () => {
        const enqueued = await request<{
          jobId?: string
          imported?: number
          athletesSynced?: number
          message?: string
          [key: string]: unknown
        }>("/api/times/sync", {
          method: "POST",
          body: JSON.stringify(input),
        })
        if (!enqueued.jobId) return enqueued

        // Idle limit, not a total one: a big import runs longer than this while still progressing.
        const idleTimeoutMs = 10 * 60 * 1000
        let lastActivity = Date.now()
        let lastSignature = ""
        for (;;) {
          const job = await request<{
            status: string
            error?: string | null
            progress?: unknown
          }>(`/api/scraper/jobs/${enqueued.jobId}`)
          if (job.status === "FAILED") {
            throw new ApiError(job.error ?? "Run scraper failed", 502, job)
          }
          if (job.status === "COMPLETED") break
          const signature = `${job.status}:${JSON.stringify(job.progress ?? null)}`
          if (signature !== lastSignature) {
            lastSignature = signature
            lastActivity = Date.now()
          }
          // Checked after the request: a phone that slept past the limit should still learn how the job ended.
          if (Date.now() - lastActivity >= idleTimeoutMs) break
          await new Promise((r) => setTimeout(r, 1500))
        }

        return request("/api/times/sync/finalize", {
          method: "POST",
          body: JSON.stringify({ jobId: enqueued.jobId }),
        })
      })()
    },

    optimalRelays(body: {
      meetId?: string
      relayEvent: string
      course?: string
      gender?: string
      relayCount?: number
      athleteIds?: string[]
      /** Times given at an intrasquad's sign-ups, by athlete id then stroke. */
      signupTimes?: Record<string, Record<string, number>>
      lockedSwimmerIds?: string[]
      withinDays?: number | null
      /** Swims older than this are left out. */
      limitDays?: number | null
    }) {
      return request<Omit<RelayResult, "teams"> & { teams?: Array<Record<string, unknown>> } & Record<string, unknown>>(
        "/api/relays/optimal",
        {
          method: "POST",
          body: JSON.stringify(body),
        }
      )
    },

    saveRelayTeam(meetId: string, body: Record<string, unknown>) {
      return request(`/api/meets/${meetId}/relays`, {
        method: "POST",
        body: JSON.stringify(body),
      })
    },

    /** Coach heat & lane for one roster summary row's round; null fields clear it. */
    setMeetHeatLane(meetId: string, input: SetHeatLaneInput) {
      return request<{ ok: true }>(`/api/meets/${meetId}/heat-lane`, {
        method: "PUT",
        body: JSON.stringify(input),
      })
    },

    deleteRelayTeam(meetId: string, body: Record<string, unknown>) {
      const params = new URLSearchParams()
      for (const [key, value] of Object.entries(body)) {
        if (value != null && String(value).trim()) {
          params.set(key, String(value))
        }
      }
      return request(`/api/meets/${meetId}/relays?${params.toString()}`, {
        method: "DELETE",
      })
    },

    /** List a picked spreadsheet's tabs, so the caller can offer a tab chooser when there's more than one. */
    listSheetTabs(input: { accessToken: string; spreadsheetId: string }) {
      return request<{ tabs: Array<{ gid: number; title: string }> }>("/api/roster/import/sheet/tabs", {
        method: "POST",
        body: JSON.stringify(input),
      })
    },

    importRosterFromSheet(input: { accessToken: string; spreadsheetId: string; gid?: number; season: string }) {
      return request<{
        created: number
        updated: number
        removed: number
        /** Of `removed`, deleted outright (no seasons left, no swims or history) */
        deleted?: number
        parsed: number
        errors: Array<{ row: number; message: string }>
        /** New athletes skipped for lacking a @gatech.edu email ("Last, First"). */
        missingEmail?: string[]
        tab?: string
      }>("/api/roster/import/sheet", {
        method: "POST",
        body: JSON.stringify(input),
      })
    },
  }
}

export type ApiClient = ReturnType<typeof createApiClient>
