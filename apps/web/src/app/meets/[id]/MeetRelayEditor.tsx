"use client"

import { useEffect, useState, useSyncExternalStore, useTransition } from "react"
import { createPortal } from "react-dom"
import { eventGenderWord, RELAY_SWIM_EVENTS } from "@swimbuzz/shared"
import { clearRelayTeamTime, deleteRelayTeam, saveRelayTeam } from "./meet-relay.actions"
import { useDontReloadWhileBusy } from "@/lib/use-dont-reload"
import type { SheetEntry } from "@/lib/meet/meet-sheet-summary"
import { normalizeEventName } from "@/lib/swim/swim-parse"
import {
  displayRelayLetter,
  effectiveRelayGender,
  effectiveRelayRound,
  relayEventKey,
  relayTeamPlace,
  relayTeamTime,
  sanitizeRelaySplitTime,
  type RelayGender,
  type RelayRound,
} from "@/lib/meet/relay-results"
import { useCanScrollDown } from "@/lib/use-can-scroll-down"
import { useEscapeToClose } from "@/lib/use-escape-to-close"
import ActionIcon from "@/components/ui/ActionIcon"
import HoverDetail from "@/components/ui/HoverDetail"
import { DetailEventBadge } from "./SwimDetailModal"

const RELAY_EVENTS = RELAY_SWIM_EVENTS

// Any letter, so an imported E, F, … relay can be edited (the relay builder still makes A–D).
const RELAY_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("")

const subscribeToNothing = () => () => {}

const RELAY_ROUNDS: Array<{ value: RelayRound; label: string }> = [
  { value: "", label: "Timed final" },
  { value: "P", label: "Prelims" },
  { value: "F", label: "Finals" },
]

const RELAY_GENDERS: Array<{ value: RelayGender; label: string }> = [
  { value: "F", label: "Women's" },
  { value: "M", label: "Men's" },
  { value: "X", label: "Mixed" },
]

type AthleteOption = { id: string; name: string; gender?: RelayGender }

type RelayForm = {
  event: string
  relayLetter: string
  relayRound: RelayRound
  gender: RelayGender
  legs: [string, string, string, string]
  legSplits: [string, string, string, string]
  resultTime: string
  resultPlace: string
}

function emptyForm(): RelayForm {
  return {
    event: RELAY_EVENTS[0],
    relayLetter: "A",
    relayRound: "",
    gender: "F",
    legs: ["", "", "", ""],
    legSplits: ["", "", "", ""],
    resultTime: "",
    resultPlace: "",
  }
}

function formFromEntry(
  entry: SheetEntry,
  athleteGenders?: Map<string, RelayGender>
): RelayForm {
  const sorted = [...(entry.relaySwimmers ?? [])].sort((a, b) => a.leg - b.leg)
  const legs: [string, string, string, string] = [1, 2, 3, 4].map((legNum) => {
    const leg = sorted.find((s) => s.leg === legNum)
    return leg?.athleteId ?? ""
  }) as [string, string, string, string]
  const legSplits: [string, string, string, string] = [1, 2, 3, 4].map((legNum) => {
    const leg = sorted.find((s) => s.leg === legNum)
    return sanitizeRelaySplitTime(leg?.splitTime) ?? ""
  }) as [string, string, string, string]

  const place = relayTeamPlace(entry)

  return {
    event: relayEventKey(entry.event) || normalizeEventName(entry.event),
    relayLetter: entry.relayLetter ?? "A",
    relayRound: effectiveRelayRound(entry),
    gender: effectiveRelayGender(entry, athleteGenders) || "F",
    legs,
    legSplits,
    resultTime: relayTeamTime(entry) ?? "",
    resultPlace: place != null && place > 0 ? String(place) : "",
  }
}

function roundLabel(round: RelayRound): string {
  if (round === "P") return "Prelims"
  if (round === "F") return "Finals"
  return "Timed final"
}

function athletesForRelayGender(
  athletes: AthleteOption[],
  relayGender: RelayGender
): AthleteOption[] {
  if (relayGender === "F") return athletes.filter((a) => a.gender === "F")
  if (relayGender === "M") return athletes.filter((a) => a.gender === "M")
  return athletes
}

/** Filter by relay gender; keep any already-selected swimmers visible in their leg. */
function relayAthleteOptions(
  athletes: AthleteOption[],
  relayGender: RelayGender,
  selectedIds: string[]
): AthleteOption[] {
  const filtered = athletesForRelayGender(athletes, relayGender)
  const byId = new Map(filtered.map((a) => [a.id, a]))
  for (const id of selectedIds) {
    if (!id || byId.has(id)) continue
    const selected = athletes.find((a) => a.id === id)
    if (selected) byId.set(id, selected)
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name))
}

function RelayModal({
  meetId,
  athletes,
  title,
  initial,
  onClose,
  allowDelete,
  allowRemoveTime,
  deleteParams,
  rosterOnly = false,
  header,
}: {
  meetId: string
  athletes: AthleteOption[]
  title: string
  /** Header like the swim detail modal's: event badge, a small line over `title`, and a line under it. */
  header?: { eventNumber?: number; kicker: string; subLine?: string }
  initial: RelayForm
  onClose: () => void
  allowDelete?: boolean
  /** Offer "Remove time": clears the team time, place and leg splits, keeping the relay. */
  allowRemoveTime?: boolean
  /** Which relay Delete and Remove time act on. */
  deleteParams?: {
    event: string
    relayLetter: string | null
    relayRound: RelayRound
    gender: RelayGender
  }
  rosterOnly?: boolean
}) {
  const [form, setForm] = useState(initial)
  const [isPending, startTransition] = useTransition()
  const loading = isPending
  const [error, setError] = useState<string | null>(null)
  // The portal needs document.body: false while server-rendering and hydrating, true after.
  const mounted = useSyncExternalStore(subscribeToNothing, () => true, () => false)
  useDontReloadWhileBusy(loading)
  useEscapeToClose(true, onClose, { disabled: loading })
  const [bodyRef, canScrollDown] = useCanScrollDown()

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.body.style.overflow = prev
    }
  }, [])

  const swimmerOptions = relayAthleteOptions(athletes, form.gender, form.legs)

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (new Set(form.legs).size !== 4) {
      setError("Pick four different swimmers")
      return
    }

    setError(null)
    startTransition(async () => {
      try {
        await saveRelayTeam(meetId, {
          event: form.event,
          relayLetter: form.relayLetter || null,
          relayRound: form.relayRound,
          gender: form.gender,
          legs: form.legs.map((athleteId, i) => ({
            leg: i + 1,
            athleteId,
            splitTime: form.legSplits[i]?.trim() || undefined,
          })),
          resultTime: form.resultTime || undefined,
          resultPlace: form.resultPlace.trim() ? Number(form.resultPlace.trim()) : undefined,
          rosterOnly,
        })
        onClose()
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to save relay")
      }
    })
  }

  function handleDelete() {
    if (!deleteParams || !confirm("Remove this relay from saved results?")) return
    setError(null)
    startTransition(async () => {
      try {
        await deleteRelayTeam(meetId, {
          event: deleteParams.event,
          relayLetter: deleteParams.relayLetter,
          relayRound: deleteParams.relayRound,
          gender: deleteParams.gender,
        })
        onClose()
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to delete relay")
      }
    })
  }

  function handleRemoveTime() {
    if (
      !deleteParams ||
      !confirm("Remove this relay's time, place and splits? The relay and its swimmers stay.")
    ) {
      return
    }
    setError(null)
    startTransition(async () => {
      try {
        await clearRelayTeamTime(meetId, {
          event: deleteParams.event,
          relayLetter: deleteParams.relayLetter,
          relayRound: deleteParams.relayRound,
          gender: deleteParams.gender,
        })
        onClose()
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to remove relay time")
      }
    })
  }

  if (!mounted) return null

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
        onClick={() => !loading && onClose()}
        aria-label="Close dialog"
      />
      <div
        className="relative z-10 flex w-full max-w-md max-h-[90vh] flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 px-4 pt-6 pb-2 sm:px-6">
          {header ? (
            <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
              {header.eventNumber ? <DetailEventBadge number={header.eventNumber} /> : null}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground-secondary">{header.kicker}</p>
                <h2 className="m-0 truncate text-lg font-semibold leading-[1.3] tracking-[-0.01em] text-foreground">
                  {title}
                </h2>
                {header.subLine ? (
                  <div className="text-sm text-foreground-secondary">{header.subLine}</div>
                ) : null}
              </div>
            </div>
          ) : (
            <h2 className="text-lg font-medium text-foreground">{title}</h2>
          )}
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4 space-y-4 sm:px-6">
          {!rosterOnly ? (
            <>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-foreground-secondary mb-1">
                Event
              </label>
              <select
                value={form.event}
                onChange={(e) => {
                  setForm((f) => ({ ...f, event: e.target.value }))
                }}
                className="w-full rounded-lg border border-border px-3 py-2 text-sm bg-background"
              >
                {RELAY_EVENTS.map((event) => (
                  <option key={event}>{event}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-foreground-secondary mb-1">
                Team
              </label>
              <select
                value={form.relayLetter}
                onChange={(e) =>
                  setForm((f) => ({ ...f, relayLetter: e.target.value }))
                }
                className="w-full rounded-lg border border-border px-3 py-2 text-sm bg-background"
              >
                {RELAY_LETTERS.map((letter) => (
                  <option key={letter} value={letter}>
                    Relay {letter}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-foreground-secondary mb-1">
                Round
              </label>
              <select
                value={form.relayRound}
                onChange={(e) =>
                  setForm((f) => ({ ...f, relayRound: e.target.value as RelayRound }))
                }
                className="w-full rounded-lg border border-border px-3 py-2 text-sm bg-background"
              >
                {RELAY_ROUNDS.map(({ value, label }) => (
                  <option key={value || "timed"} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-foreground-secondary mb-1">
                Gender
              </label>
              <select
                value={form.gender}
                onChange={(e) => {
                  const gender = e.target.value as RelayGender
                  const genderAllowed = new Set(
                    athletesForRelayGender(athletes, gender).map((a) => a.id)
                  )
                  setForm((f) => ({
                    ...f,
                    gender,
                    legs: f.legs.map((id) =>
                      id && genderAllowed.has(id) ? id : ""
                    ) as RelayForm["legs"],
                  }))
                }}
                className="w-full rounded-lg border border-border px-3 py-2 text-sm bg-background"
              >
                {RELAY_GENDERS.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>
            </>
          ) : null}

          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-medium text-foreground-secondary">
              <span className="w-6 shrink-0">#</span>
              <span className="flex-1">Swimmer</span>
              <span className="w-24 shrink-0">Split</span>
            </div>
            {form.legs.map((athleteId, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="w-6 text-xs text-foreground-tertiary dark:text-foreground-tertiary shrink-0">
                  {i + 1}
                </span>
                <select
                  required
                  value={athleteId}
                  onChange={(e) => {
                    const legs = [...form.legs] as [string, string, string, string]
                    legs[i] = e.target.value
                    setForm((f) => ({ ...f, legs }))
                  }}
                  className="flex-1 rounded-lg border border-border px-3 py-2 text-sm bg-background"
                >
                  <option value="">Select swimmer…</option>
                  {swimmerOptions.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="1:23.45"
                  value={form.legSplits[i]}
                  onChange={(e) => {
                    const legSplits = [...form.legSplits] as [
                      string,
                      string,
                      string,
                      string,
                    ]
                    legSplits[i] = e.target.value
                    setForm((f) => ({ ...f, legSplits }))
                  }}
                  className="w-24 rounded-lg border border-border px-2 py-2 text-sm font-mono bg-background"
                />
              </div>
            ))}
          </div>

          {!rosterOnly ? (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-foreground-secondary mb-1">
                Time
              </label>
              <input
                type="text"
                placeholder="1:23.45"
                value={form.resultTime}
                onChange={(e) =>
                  setForm((f) => ({ ...f, resultTime: e.target.value }))
                }
                className="w-full rounded-lg border border-border px-3 py-2 text-sm font-mono bg-background"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-foreground-secondary mb-1">
                Place
              </label>
              <input
                type="number"
                min={1}
                placeholder="1"
                value={form.resultPlace}
                onChange={(e) =>
                  setForm((f) => ({ ...f, resultPlace: e.target.value }))
                }
                className="w-full rounded-lg border border-border px-3 py-2 text-sm bg-background"
              />
            </div>
          </div>
          ) : null}

          {error && (
            <p className="text-sm text-error">{error}</p>
          )}
          </div>

          <div className={`shrink-0 flex gap-3 border-t px-4 pb-4 sm:px-6 transition-[padding,border-color] ${canScrollDown ? "border-border-secondary pt-4" : "border-transparent pt-2"}`}>
            {allowDelete && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={loading}
                className="rounded-lg border border-error-border px-4 py-2.5 text-sm font-medium text-error hover:bg-error-bg disabled:opacity-50"
              >
                Delete
              </button>
            )}
            {allowRemoveTime && (
              <button
                type="button"
                onClick={handleRemoveTime}
                disabled={loading}
                aria-label="Remove time"
                className="group relative inline-flex shrink-0 items-center justify-center rounded-lg border border-error-border p-2.5 text-error hover:bg-error-bg disabled:opacity-50"
              >
                <ActionIcon kind="removeTime" className="h-5 w-5" />
                <HoverDetail label="Remove time" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="flex-1 rounded-lg border border-border px-4 py-2.5 text-sm font-medium bg-background hover:bg-fill"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || form.legs.some((id) => !id)}
              className="flex-1 rounded-lg border border-primary bg-primary-bg px-4 py-2.5 text-sm font-medium text-accent hover:bg-primary-bg-hover disabled:opacity-50"
            >
              {loading ? "Saving…" : rosterOnly ? "Save roster" : "Save relay"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  )
}

export function AddMeetRelayButton({
  meetId,
  athletes,
}: {
  meetId: string
  athletes: AthleteOption[]
}) {
  const [open, setOpen] = useState(false)

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={athletes.length < 4}
        className="text-xs px-3 py-1.5 border border-border rounded-lg bg-background hover:bg-fill disabled:opacity-40 transition-colors"
      >
        Add relay
      </button>
    )
  }

  return (
    <RelayModal
      meetId={meetId}
      athletes={athletes}
      title="Add relay"
      initial={emptyForm()}
      onClose={() => setOpen(false)}
    />
  )
}

export function EditRelayButton({
  meetId,
  athletes,
  entry,
  className,
  open: openProp,
  onOpenChange,
  hideTrigger = false,
}: {
  meetId: string
  athletes: AthleteOption[]
  entry: SheetEntry
  className?: string
  /** Controlled open state, so the editor can also be opened from elsewhere (e.g. a detail modal). */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** Render only the editor modal (opened via `open`), without the pencil button. */
  hideTrigger?: boolean
}) {
  const [openState, setOpenState] = useState(false)
  const open = openProp ?? openState
  const setOpen = onOpenChange ?? setOpenState
  const rosterOnly = !entry.manual
  const hasResult =
    Boolean(relayTeamTime(entry)) ||
    (relayTeamPlace(entry) ?? 0) > 0 ||
    (entry.relaySwimmers ?? []).some((s) => s.splitTime || s.splits?.length)
  const round = effectiveRelayRound(entry)
  const athleteGenders = new Map(
    athletes
      .filter((a): a is AthleteOption & { gender: RelayGender } => a.gender === "M" || a.gender === "F")
      .map((a) => [a.id, a.gender])
  )
  const gender = effectiveRelayGender(entry, athleteGenders) || "F"
  // Like the swim detail modal's header: "Women 200 Free Relay" over "Relay A · Finals".
  const eventTitle = [eventGenderWord(gender), entry.event].filter(Boolean).join(" ")
  const subLine = [`Relay ${displayRelayLetter(entry.relayLetter)}`, round ? roundLabel(round) : null]
    .filter(Boolean)
    .join(" · ")

  return (
    <>
      {hideTrigger ? null : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={
            className ??
            "p-1 rounded text-foreground-tertiary hover:text-foreground hover:bg-fill disabled:opacity-50 transition-colors"
          }
          aria-label={rosterOnly ? "Edit relay roster" : "Edit relay"}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 20 20"
            fill="currentColor"
            className="w-4 h-4"
            aria-hidden="true"
          >
            <path d="M13.586 3.586a2 2 0 112.828 2.828l-.793.793-2.828-2.828.793-.793zM11.379 5.793L3 14.172V17h2.828l8.38-8.379-2.83-2.828z" />
          </svg>
        </button>
      )}
      {open ? (
        <RelayModal
          meetId={meetId}
          athletes={athletes}
          title={eventTitle}
          header={{
            eventNumber: entry.eventNumber > 0 ? entry.eventNumber : undefined,
            kicker: rosterOnly ? "Edit roster" : "Edit relay",
            subLine,
          }}
          initial={formFromEntry(entry, athleteGenders)}
          onClose={() => setOpen(false)}
          allowDelete={entry.manual === true}
          allowRemoveTime={hasResult}
          rosterOnly={rosterOnly}
          deleteParams={{
            event: relayEventKey(entry.event) || normalizeEventName(entry.event),
            relayLetter: entry.relayLetter ?? null,
            relayRound: round,
            gender,
          }}
        />
      ) : null}
    </>
  )
}
