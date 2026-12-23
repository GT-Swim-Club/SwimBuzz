import { useCallback, useEffect, useRef, useState } from "react"
import { AppState } from "react-native"
import { ApiError, type PracticeEditLockInfo } from "@swimbuzz/api"
import { api } from "../../../lib/api"
import { formToBody, isPracticeSaveable, isUntouchedForm, withSavedSetIds, type PracticeForm } from "./practice-form"

/** Web's AUTOSAVE_DELAY_MS and PRACTICE_EDIT_LOCK_HEARTBEAT_MS. */
const AUTOSAVE_DELAY_MS = 700
const HEARTBEAT_MS = 5000

export type AutosaveStatus = "idle" | "saving" | "saved" | "error"

/** Why the editor can't (or can no longer) edit: someone else holds the practice's lock. */
export type LockBlock = { holder: string; message: string }

function lockFromError(err: unknown): PracticeEditLockInfo | null {
  if (!(err instanceof ApiError) || err.status !== 409) return null
  const body = err.body as { lock?: PracticeEditLockInfo } | null
  return body?.lock ?? { locked: true, lockedByMe: false, lockedBy: null, expiresAt: null }
}

function holderName(lock: PracticeEditLockInfo | null) {
  return lock?.lockedBy?.name?.trim() || "Someone else"
}

/**
 * Autosave + edit lock for the mobile practice editor — the same protocol as web's
 * PracticeEditor.tsx: edit sessions hold /api/practices/[id]/lock (heartbeat every 5s, sent
 * as x-practice-edit-lock-token on saves); a new practice is created as a draft on its first
 * saveable change and then locked; a takeover request (yieldRequested) saves, releases and
 * ends the session. Nothing is created or saved until the user actually changes something.
 */
export function usePracticeAutosave({
  practiceId,
  form,
  onSaved,
}: {
  /** The practice being edited; null for a new one (created on first save). */
  practiceId: string | null
  form: PracticeForm
  /** After each save, with the server's practice: adopt its set ids into the live form. */
  onSaved: (saved: Record<string, unknown>) => void
}) {
  const [persistedId, setPersistedId] = useState<string | null>(practiceId)
  const [status, setStatus] = useState<AutosaveStatus>("idle")
  const [error, setError] = useState<string | null>(null)
  /** Set while the lock is held by someone else (on open) or after losing it. */
  const [blocked, setBlocked] = useState<LockBlock | null>(null)
  /** True once this session holds the lock (always true for an unsaved new practice). */
  const [ready, setReady] = useState(practiceId === null)

  const formRef = useRef(form)
  formRef.current = form
  const onSavedRef = useRef(onSaved)
  onSavedRef.current = onSaved
  const idRef = useRef<string | null>(practiceId)
  const tokenRef = useRef<string | null>(null)
  const savedRef = useRef<string>(JSON.stringify(form))
  const initialRef = useRef(form)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inFlightRef = useRef<Promise<void> | null>(null)
  const endedRef = useRef(false)

  const endSession = useCallback((block: LockBlock) => {
    endedRef.current = true
    tokenRef.current = null
    if (timerRef.current) clearTimeout(timerRef.current)
    setBlocked(block)
  }, [])

  /** `createUntouched`: create a new practice even if nothing was put in it (publishing it). */
  const runSave = useCallback(async (createUntouched = false): Promise<void> => {
    if (endedRef.current) return
    if (inFlightRef.current) {
      await inFlightRef.current
      if (endedRef.current) return
    }
    const snapshot = formRef.current
    if (!isPracticeSaveable(snapshot)) return
    const existingId = idRef.current
    // Opening a new practice and leaving it alone saves nothing, like web.
    if (!existingId && !createUntouched && isUntouchedForm(snapshot, initialRef.current)) return
    if (JSON.stringify(snapshot) === savedRef.current && existingId) {
      setStatus("saved")
      return
    }
    if (existingId && !tokenRef.current) return

    setStatus("saving")
    setError(null)
    const request = (async () => {
      try {
        const saved = existingId
          ? await api.updatePractice(existingId, formToBody(snapshot, snapshot.published), tokenRef.current)
          : // A new practice always starts as a draft, like web; publishing is its own step.
            await api.createPractice(formToBody(snapshot, false))
        const savedRecord = saved as unknown as Record<string, unknown>
        if (!existingId) {
          const id = String(savedRecord.id)
          idRef.current = id
          setPersistedId(id)
          try {
            const lock = await api.acquirePracticeLock(id)
            tokenRef.current = lock.token ?? null
          } catch {
            setError("Created the practice, but couldn't start an edit session.")
          }
        }
        // What's saved now is the snapshot with the server's set ids; the screen adopts the same
        // ids, so an unchanged form doesn't trigger another save.
        savedRef.current = JSON.stringify(withSavedSetIds(snapshot, savedRecord))
        onSavedRef.current(savedRecord)
        setStatus("saved")
      } catch (err) {
        const lock = lockFromError(err)
        if (lock) {
          endSession({
            holder: holderName(lock),
            message: `${holderName(lock)} is editing this practice now. Your last changes may not have saved.`,
          })
          return
        }
        setStatus("error")
        setError(err instanceof Error ? err.message : "Autosave failed. Your changes are still here.")
      }
    })()
    inFlightRef.current = request
    try {
      await request
    } finally {
      if (inFlightRef.current === request) inFlightRef.current = null
    }
  }, [endSession])

  // Debounced autosave after each change (only once the user has changed something).
  useEffect(() => {
    if (endedRef.current || !ready) return
    const serialized = JSON.stringify(form)
    if (!idRef.current && isUntouchedForm(form, initialRef.current)) {
      // Changed and changed back before it was ever saved: drop the save that was waiting.
      if (timerRef.current) clearTimeout(timerRef.current)
      timerRef.current = null
      return
    }
    if (serialized === savedRef.current) return
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      void runSave()
    }, AUTOSAVE_DELAY_MS)
  }, [form, ready, runSave])

  const acquire = useCallback(async (force: boolean) => {
    const id = idRef.current
    if (!id) return
    try {
      const lock = await api.acquirePracticeLock(id, { force })
      tokenRef.current = lock.token ?? null
      endedRef.current = false
      setBlocked(null)
      setReady(true)
    } catch (err) {
      const lock = lockFromError(err)
      setBlocked({
        holder: holderName(lock),
        message: lock
          ? `${holderName(lock)} is editing this practice.`
          : err instanceof Error
            ? err.message
            : "Couldn't start editing.",
      })
    }
  }, [])

  // Editing an existing practice: take the lock on open.
  useEffect(() => {
    if (practiceId) void acquire(false)
  }, [practiceId, acquire])

  // Heartbeat; honor takeover requests like web (save, release, end the session).
  useEffect(() => {
    const interval = setInterval(async () => {
      const id = idRef.current
      const token = tokenRef.current
      if (!id || !token || endedRef.current || AppState.currentState !== "active") return
      try {
        const lock = await api.heartbeatPracticeLock(id, token)
        if (lock.yieldRequested) {
          if (timerRef.current) clearTimeout(timerRef.current)
          await runSave()
          await api.releasePracticeLock(id, token).catch(() => undefined)
          endSession({
            holder: "Someone else",
            message: "Someone else took over editing this practice. Your latest changes were saved.",
          })
        }
      } catch (err) {
        const lock = lockFromError(err)
        if (lock) {
          endSession({
            holder: holderName(lock),
            message: `${holderName(lock)} took over editing this practice.`,
          })
        }
      }
    }, HEARTBEAT_MS)
    return () => clearInterval(interval)
  }, [runSave, endSession])

  // Save right away when the app goes to the background.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active" && timerRef.current) {
        clearTimeout(timerRef.current)
        timerRef.current = null
        void runSave()
      }
    })
    return () => sub.remove()
  }, [runSave])

  /** Flush any pending save, then release the lock. Returns the practice id (null if never saved). */
  const finish = useCallback(async (): Promise<string | null> => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    if (!endedRef.current) await runSave()
    const id = idRef.current
    const token = tokenRef.current
    endedRef.current = true
    tokenRef.current = null
    if (id && token) await api.releasePracticeLock(id, token).catch(() => undefined)
    return id
  }, [runSave])

  /** Save now (Publish), without waiting for the debounce; creates the practice if it's new. */
  const saveNow = useCallback(async () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    await runSave(true)
  }, [runSave])

  // Leaving without Done (e.g. a swipe back): release the lock; the last change was autosaved.
  useEffect(
    () => () => {
      const id = idRef.current
      const token = tokenRef.current
      if (timerRef.current) clearTimeout(timerRef.current)
      if (!endedRef.current && id && token) {
        void (async () => {
          await inFlightRef.current?.catch(() => undefined)
          if (JSON.stringify(formRef.current) !== savedRef.current && isPracticeSaveable(formRef.current)) {
            await api
              .updatePractice(id, formToBody(formRef.current, formRef.current.published), token)
              .catch(() => undefined)
          }
          await api.releasePracticeLock(id, token).catch(() => undefined)
        })()
      }
    },
    []
  )

  const dirty = JSON.stringify(form) !== savedRef.current
  /** A new practice with nothing in it yet: leaving is a cancel, nothing is saved. */
  const untouched = !persistedId && status !== "saving" && isUntouchedForm(form, initialRef.current)

  return {
    persistedId,
    status,
    error,
    blocked,
    ready,
    dirty,
    untouched,
    takeOver: () => acquire(true),
    finish,
    saveNow,
    lockToken: () => tokenRef.current,
  }
}
