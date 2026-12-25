"use client"

import { useMemo, useState } from "react"
import { DatePicker, TimePicker } from "@/components/ui/CustomDateTimePicker"
import HoverDetail from "@/components/ui/HoverDetail"
import { DialogActions, Field, fieldInputClass, FieldRow, FormError, TimeInput } from "@/components/ui/FormFields"
import Modal from "@/components/ui/Modal"
import AthletePairingSelect, { rosterOptionsFromLastFirst } from "@/components/meet/AthletePairingSelect"
import { toDateInput, toTimeInput } from "@/lib/date-input"
import { parseTypedTime } from "@swimbuzz/shared"
import { formatTime } from "@/lib/utils"
import {
  formatZonedInstant,
  zonedTimeToUtc,
  type IntrasquadEventItem,
  type IntrasquadSwimmerItem,
} from "@swimbuzz/shared"
import { cardClass, Checkbox, ConfirmModal, Empty, EventBadge, pbButtonClass, primaryButtonClass, secondaryButtonClass, TeamPillToneFor, type RunProps } from "./ui"
import { entrySeed, seedCheck } from "@swimbuzz/shared/intrasquad"

const CHECK_LABELS = { fast: "Faster than best", slow: "Slower than best", none: "No time on record" } as const

export default function EntriesTab(props: RunProps) {
  const { state, run, pending } = props
  const [editing, setEditing] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [reopening, setReopening] = useState(false)
  const [query, setQuery] = useState("")
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = state.swimmers.filter((s) => words.every((w) => s.name.toLowerCase().includes(w)))
  const events = new Map(state.events.map((e) => [e.id, e]))
  const closes = state.settings.signupClosesAt
  // Someone who hasn't signed up yet has nothing to edit until they're picked.
  const available = state.roster.filter((a) => !state.swimmers.some((s) => s.athleteId === a.athleteId))

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {state.heatSheetFinal ? null : (
          <>
            <button
              type="button"
              disabled={pending || state.events.length === 0}
              onClick={() =>
                // Opening them again drops the event order.
                state.eventsOrdered && !state.settings.signupsOpen
                  ? setReopening(true)
                  : run({ type: "settings", signupsOpen: !state.settings.signupsOpen })
              }
              className={state.settings.signupsOpen ? secondaryButtonClass : primaryButtonClass}
            >
              {state.settings.signupsOpen ? "Close Sign-Ups" : "Open Sign-Ups"}
            </button>
            <button type="button" onClick={() => setSettingsOpen(true)} className={secondaryButtonClass}>
              Sign-Up Settings
            </button>
          </>
        )}
        <button type="button" disabled={state.events.length === 0} onClick={() => setAdding(true)} className={secondaryButtonClass}>
          Add Swimmer
        </button>
        {state.settings.signupsOpen && closes ? (
          <span className="text-sm tabular-nums text-foreground-secondary">Closes {formatZonedInstant(closes, state.timeZone).date}</span>
        ) : null}
        {state.swimmers.length > 0 ? (
          <input
            type="search"
            aria-label="Search swimmers"
            placeholder={`Search ${state.swimmers.length} ${state.swimmers.length === 1 ? "swimmer" : "swimmers"}…`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className={`${fieldInputClass} max-sm:w-full sm:ml-auto sm:max-w-64`}
          />
        ) : null}
      </div>

      {state.swimmers.length === 0 ? (
        <Empty
          action={
            state.events.length === 0 ? (
              <button type="button" onClick={() => props.goTo("events")} className={primaryButtonClass}>
                Add Events
              </button>
            ) : null
          }
        >
          {state.events.length === 0 ? "No events yet." : "No sign-ups yet."}
        </Empty>
      ) : shown.length === 0 ? (
        <Empty>No matching swimmers.</Empty>
      ) : (
        <ul className={cardClass}>
          {shown.map((s) => (
            <li key={s.athleteId} className="border-t border-border first:border-t-0">
              <button
                type="button"
                onClick={() => setEditing(s.athleteId)}
                className="flex w-full flex-col gap-1.5 px-4 py-2.5 text-left transition-colors hover:bg-background-hover md:flex-row md:items-center md:gap-4"
              >
                <span
                  className={`flex w-56 shrink-0 items-center text-sm font-medium ${s.scratched ? "text-foreground-tertiary line-through" : "text-foreground"}`}
                >
                  <span className="truncate">{s.name}</span>
                  <TeamPillToneFor settings={state.settings} team={s.team} />
                </span>
                <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  {s.entries
                    .map((entry) => ({ entry, event: events.get(entry.eventId) }))
                    .filter((x): x is { entry: (typeof x)["entry"]; event: IntrasquadEventItem } => x.event != null)
                    .sort((a, b) => state.events.indexOf(a.event) - state.events.indexOf(b.event))
                    .map(({ entry, event }) => {
                      const seedMs = entry.coachSeedMs ?? entry.seedMs
                      const best = state.bests[s.athleteId]?.[event.event]
                      const check = seedMs != null ? seedCheck(seedMs, best) : null
                      return (
                        <span
                          key={entry.eventId}
                          className={`relative whitespace-nowrap ${entry.scratched ? "text-foreground-tertiary line-through" : "text-foreground-secondary"}`}
                        >
                          {event.event}
                          {seedMs != null ? (
                            <span className={`ml-1.5 tabular-nums ${check && !entry.scratched ? "text-warning-text" : "text-foreground"}`}>
                              {formatTime(seedMs)}
                            </span>
                          ) : null}
                          {check ? <HoverDetail label={best ? `${CHECK_LABELS[check]} (${formatTime(best)})` : CHECK_LABELS[check]} /> : null}
                        </span>
                      )
                    })}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {reopening ? (
        <ConfirmModal
          title="Open sign-ups and clear the event order?"
          confirmLabel="Open Sign-Ups"
          pending={pending}
          onClose={() => setReopening(false)}
          onConfirm={async () => {
            await run({ type: "settings", signupsOpen: true })
            setReopening(false)
          }}
        />
      ) : null}
      {adding ? (
        <AddSwimmerModal
          available={available}
          onClose={() => setAdding(false)}
          onPick={(id) => {
            setAdding(false)
            setEditing(id)
          }}
        />
      ) : null}
      {editing ? <SwimmerModal key={editing} {...props} athleteId={editing} onClose={() => setEditing(null)} /> : null}
      {settingsOpen ? <SignupSettingsModal {...props} onClose={() => setSettingsOpen(false)} /> : null}
    </div>
  )
}

function AddSwimmerModal({
  available,
  onPick,
  onClose,
}: {
  available: RunProps["state"]["roster"]
  onPick: (athleteId: string) => void
  onClose: () => void
}) {
  const [id, setId] = useState("")
  const roster = useMemo(
    () => rosterOptionsFromLastFirst(available.map((a) => ({ id: a.athleteId, name: a.nameLastFirst }))),
    [available]
  )
  return (
    <Modal
      open
      onClose={onClose}
      maxWidth="sm"
      title="Add Swimmer"
      onSubmit={(e) => {
        e.preventDefault()
        onPick(id)
      }}
      footer={<DialogActions onCancel={onClose} submitLabel="Next" pending={false} submitDisabled={!id} />}
    >
      <AthletePairingSelect
        value={id}
        roster={roster}
        onChange={setId}
        label="Swimmer"
        placeholder="Search swimmers…"
      />
    </Modal>
  )
}

/** A swimmer's events and times, as a coach edits them. */
function SwimmerModal({ state, run, pending, error: failure, athleteId, onClose }: RunProps & { athleteId: string; onClose: () => void }) {
  const swimmer: IntrasquadSwimmerItem | undefined = state.swimmers.find((s) => s.athleteId === athleteId)
  const athlete = state.roster.find((a) => a.athleteId === athleteId)
  const gender = swimmer?.gender ?? athlete?.gender
  // What they're already in comes first, as it was when this opened.
  const [entered] = useState(() => new Set(swimmer?.entries.map((e) => e.eventId)))
  const events = state.events
    .filter((e) => e.gender === "X" || e.gender === gender)
    .sort((a, b) => Number(entered.has(b.id)) - Number(entered.has(a.id)))
  const [picked, setPicked] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (swimmer?.entries ?? []).map((e) => {
        const seed = entrySeed(swimmer!, e.eventId)
        return [e.eventId, seed != null ? formatTime(seed) : ""]
      })
    )
  )
  const [error, setError] = useState<string | null>(null)
  // Whether the page's latest error came from this dialog.
  const [failed, setFailed] = useState(false)
  const bests = state.bests[athleteId] ?? {}

  async function save() {
    const entries: { eventId: string; seedMs: number | null }[] = []
    for (const event of events) {
      if (!(event.id in picked)) continue
      const seedMs = event.isRelay ? null : parseTypedTime(picked[event.id])
      if (!event.isRelay && seedMs == null) return setError(`Enter a time for ${event.event}`)
      entries.push({ eventId: event.id, seedMs })
    }
    await act({ type: "saveSwimmer", athleteId, entries })
  }

  async function act(command: Parameters<RunProps["run"]>[0]) {
    setError(null)
    setFailed(false)
    if (await run(command)) onClose()
    else setFailed(true)
  }

  const message = error ?? (failed ? failure : null)
  return (
    <Modal
      open
      onClose={onClose}
      closeDisabled={pending}
      maxWidth="md"
      title={swimmer?.name ?? athlete?.name}
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
      footer={
        <>
          {message ? (
            <div className="shrink-0 px-4 py-3 sm:px-6">
              <FormError>{message}</FormError>
            </div>
          ) : null}
          <DialogActions
            onCancel={onClose}
            submitLabel="Save"
            pending={pending}
            submitDisabled={!swimmer && Object.keys(picked).length === 0}
            onDelete={swimmer && !state.heatSheetFinal ? () => act({ type: "removeSwimmer", athleteId }) : undefined}
            deletePrompt="Remove from the meet?"
          />
        </>
      }
    >
      <ul className="-my-1">
        {events.map((event) => {
          const on = event.id in picked
          const entry = swimmer?.entries.find((e) => e.eventId === event.id)
          const best = bests[event.event]
          return (
            <li key={event.id} className="flex min-h-12 items-center gap-3 border-t border-border first:border-t-0">
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-sm text-foreground">
                <Checkbox
                  checked={on}
                  disabled={state.heatSheetFinal && Boolean(entry)}
                  onChange={() =>
                    setPicked((prev) => {
                      const { [event.id]: had, ...rest } = prev
                      return had !== undefined ? rest : { ...prev, [event.id]: "" }
                    })
                  }
                />
                <EventBadge number={event.number} />
                <span className={`truncate ${entry?.scratched ? "line-through" : ""}`}>{event.event}</span>
              </label>
              {on && entry && (state.heatSheetFinal || entry.scratched) ? (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => run({ type: "scratch", athleteId, eventId: event.id, scratched: !entry.scratched })}
                  className="text-sm font-medium text-foreground-secondary hover:text-primary"
                >
                  {entry.scratched ? "Restore" : "Scratch"}
                </button>
              ) : null}
              {on && !event.isRelay ? (
                <>
                  {best && picked[event.id] !== formatTime(best) ? (
                    <button
                      type="button"
                      onClick={() => setPicked((prev) => ({ ...prev, [event.id]: formatTime(best) }))}
                      className={pbButtonClass}
                    >
                      Use PB {formatTime(best)}
                    </button>
                  ) : null}
                  <span className="w-24">
                    <TimeInput
                      ariaLabel={`${event.event} time`}
                      placeholder=""
                      value={picked[event.id]}
                      onChange={(value) => setPicked((prev) => ({ ...prev, [event.id]: value }))}
                    />
                  </span>
                </>
              ) : null}
            </li>
          )
        })}
      </ul>
      {swimmer ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => act({ type: "scratch", athleteId, scratched: !swimmer.scratched })}
          className={`${secondaryButtonClass} w-full`}
        >
          {swimmer.scratched ? "Restore to Meet" : "Scratch from Meet"}
        </button>
      ) : null}
    </Modal>
  )
}

function SignupSettingsModal({ state, run, pending, onClose }: RunProps & { onClose: () => void }) {
  const { signupClosesAt, maxEvents, maxRelays } = state.settings
  const [date, setDate] = useState(toDateInput(signupClosesAt, state.timeZone))
  const [time, setTime] = useState(toTimeInput(signupClosesAt, state.timeZone) || "23:59")
  const [events, setEvents] = useState(maxEvents?.toString() ?? "")
  const [relays, setRelays] = useState(maxRelays?.toString() ?? "")
  const limit = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text) : null)
  const counts = useMemo(
    () =>
      [
        { label: "Max Events", value: events, set: setEvents },
        { label: "Max Relays", value: relays, set: setRelays },
      ] as const,
    [events, relays]
  )
  return (
    <Modal
      open
      onClose={onClose}
      closeDisabled={pending}
      maxWidth="sm"
      title="Sign-Up Settings"
      onSubmit={async (e) => {
        e.preventDefault()
        const saved = await run({
          type: "settings",
          signupClosesAt: date ? zonedTimeToUtc(date, time || "23:59", state.timeZone).toISOString() : null,
          maxEvents: limit(events),
          maxRelays: limit(relays),
        })
        if (saved) onClose()
      }}
      footer={<DialogActions onCancel={onClose} submitLabel="Save" pending={pending} />}
    >
      <FieldRow>
        <Field label="Closes">
          <DatePicker value={date} onChange={setDate} ariaLabel="Closing date" clearable />
        </Field>
        <Field label="Time">
          <TimePicker value={time} onChange={setTime} ariaLabel="Closing time" clearable={false} disabled={!date} />
        </Field>
      </FieldRow>
      <FieldRow>
        {counts.map(({ label, value, set }) => (
          <Field key={label} label={label}>
            <input
              inputMode="numeric"
              aria-label={label}
              placeholder="No limit"
              value={value}
              onChange={(e) => set(e.target.value.replace(/\D/g, "").slice(0, 2))}
              className={fieldInputClass}
            />
          </Field>
        ))}
      </FieldRow>
    </Modal>
  )
}
