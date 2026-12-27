"use client"

import { useEffect, useMemo, useState } from "react"
import { AppIcon } from "@/components/ui/AppIcon"
import { DatePicker, TimePicker } from "@/components/ui/CustomDateTimePicker"
import HoverDetail from "@/components/ui/HoverDetail"
import { DialogActions, Field, fieldInputClass, FieldRow, FormError } from "@/components/ui/FormFields"
import Modal from "@/components/ui/Modal"
import { SegmentedToggle, segmentedIconClass, segmentedIconOptionClass, segmentedIconStroke } from "@/components/ui/SegmentedToggle"
import AthletePairingSelect, { rosterOptionsFromLastFirst } from "@/components/meet/AthletePairingSelect"
import { toDateInput, toTimeInput } from "@/lib/date-input"
import { intrasquadEntryName, intrasquadEventName, zonedTimeToUtc, type IntrasquadSwimmerItem } from "@swimbuzz/shared"
import {
  bandClass,
  cardClass,
  Checkbox,
  ConfirmModal,
  Empty,
  EventBadge,
  iconButtonClass,
  primaryButtonClass,
  secondaryButtonClass,
  TeamPillToneFor,
  type RunProps,
} from "./ui"
import {
  entriesByEvent,
  entrySeed,
  readTyped,
  signupsOpenAt,
  swimmerEntries,
  swimmersByGender,
  toggleTyped,
  typedTimes,
  type ListedEntry,
  type TypedTimes,
} from "@swimbuzz/shared/intrasquad"
import { EventTime, RelayTimes } from "./EntryTimes"

const VIEWS = [
  { value: "swimmers", label: "Swimmers", icon: "roster" },
  { value: "events", label: "Events", icon: "eventOrder" },
] as const

const rowClass = "flex w-full border-t border-border px-4 text-left text-sm transition-colors hover:bg-background-hover"

/** The time now, kept up to date only for when `at` passes. */
function useNowPast(at: string | null): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const wait = at ? Date.parse(at) - Date.now() : NaN
    // Longer than a timer can wait; the page won't be open that long.
    if (!(wait < 2 ** 31)) return
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, wait))
    return () => clearTimeout(timer)
  }, [at])
  return now
}

export default function EntriesTab(props: RunProps) {
  const { state } = props
  const [editing, setEditing] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [view, setView] = useState<(typeof VIEWS)[number]["value"]>("swimmers")
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState("")
  const now = useNowPast(state.settings.signupClosesAt)
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = state.swimmers.filter((s) => words.every((w) => s.name.toLowerCase().includes(w)))
  const open = signupsOpenAt(state.settings, now)
  const noEvents = state.events.length === 0
  const hasSwimmers = state.swimmers.length > 0
  const searchLabel = `Search ${state.swimmers.length} ${state.swimmers.length === 1 ? "swimmer" : "swimmers"}…`
  // Someone who hasn't signed up yet has nothing to edit until they're picked.
  const available = state.roster.filter((a) => !state.swimmers.some((s) => s.athleteId === a.athleteId))

  function closeSearch() {
    setSearching(false)
    setQuery("")
  }

  if (noEvents && !hasSwimmers) {
    return (
      <Empty
        action={
          <button type="button" onClick={() => props.goTo("events")} className={primaryButtonClass}>
            Add Events
          </button>
        }
      >
        No events yet.
      </Empty>
    )
  }

  return (
    <>
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          {hasSwimmers ? (
            <>
              <SegmentedToggle
                selectedIndex={VIEWS.findIndex((v) => v.value === view)}
                className="shrink-0 rounded-lg border border-border bg-background"
              >
                {VIEWS.map((v) => (
                  <button
                    key={v.value}
                    type="button"
                    aria-label={v.label}
                    aria-pressed={v.value === view}
                    onClick={() => setView(v.value)}
                    className={segmentedIconOptionClass}
                  >
                    <AppIcon name={v.icon} className={segmentedIconClass} strokeWidth={segmentedIconStroke} />
                    <HoverDetail label={v.label} />
                  </button>
                ))}
              </SegmentedToggle>
              {searching ? (
                <div className="relative min-w-0 max-sm:flex-1 sm:w-64">
                  <input
                    type="search"
                    autoFocus
                    aria-label="Search swimmers"
                    placeholder={searchLabel}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") closeSearch()
                    }}
                    onBlur={() => {
                      if (!query.trim()) closeSearch()
                    }}
                    className={`${fieldInputClass} pr-9 [&::-webkit-search-cancel-button]:hidden`}
                  />
                  <button
                    type="button"
                    aria-label="Close search"
                    onClick={closeSearch}
                    className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-foreground-tertiary transition-colors hover:text-foreground"
                  >
                    <AppIcon name="x" className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  aria-label="Search swimmers"
                  onClick={() => setSearching(true)}
                  className={`${iconButtonClass} border-border bg-background text-foreground hover:bg-background-hover`}
                >
                  <AppIcon name="search" className="h-4 w-4" />
                  <HoverDetail label="Search" />
                </button>
              )}
            </>
          ) : null}
          {/* On a phone the search takes the rest of the row. */}
          <div className={`ml-auto flex shrink-0 items-center gap-2 ${searching ? "max-sm:hidden" : ""}`}>
            {state.heatSheetFinal ? null : (
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label={open ? "Sign-Ups Open" : "Sign-Ups Closed"}
                onClick={() => setSettingsOpen(true)}
                className={`${secondaryButtonClass} h-[38px] whitespace-nowrap`}
              >
                <span aria-hidden className={`size-2 rounded-full ${open ? "bg-success-text" : "bg-foreground-tertiary"}`} />
                {open ? "Open" : "Closed"}
              </button>
            )}
            <button
              type="button"
              aria-label="Add Swimmer"
              disabled={noEvents}
              onClick={() => setAdding(true)}
              className={`${iconButtonClass} border-primary bg-primary-bg text-accent hover:bg-primary-bg-hover`}
            >
              <AppIcon name="plus" className="h-4 w-4" />
              <HoverDetail label="Add Swimmer" />
            </button>
          </div>
        </div>

        {shown.length === 0 ? (
          <Empty>{hasSwimmers ? "No matching swimmers." : "No sign-ups yet."}</Empty>
        ) : (
          <section className={cardClass}>
            {view === "swimmers" ? (
              <SwimmerList state={state} swimmers={shown} onEdit={setEditing} />
            ) : (
              <EventList state={state} swimmers={shown} onEdit={setEditing} />
            )}
          </section>
        )}
      </div>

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
    </>
  )
}

type ListProps = Pick<RunProps, "state"> & { swimmers: IntrasquadSwimmerItem[]; onEdit: (athleteId: string) => void }

/** An entry's time, or a relay's leg times. */
function EntryTimes({ entry }: { entry: ListedEntry }) {
  const color = entry.scratched ? "text-foreground-tertiary line-through" : entry.check ? "text-warning-text" : "text-foreground"
  if (entry.legs.length === 0) return entry.time ? <span className={`font-medium tabular-nums ${color}`}>{entry.time}</span> : null
  return (
    <span className={`flex flex-wrap gap-x-2 text-[13px] font-medium tabular-nums ${color}`}>
      {entry.legs.map((leg, i) => (
        <span key={i} className={`relative whitespace-nowrap ${leg.check ? "text-warning-text" : ""}`}>
          {leg.tag ? <span className="mr-1 text-[10px] font-semibold text-foreground-tertiary">{leg.tag}</span> : null}
          {leg.time}
          {leg.check ? <HoverDetail label={leg.check} /> : null}
        </span>
      ))}
    </span>
  )
}

function SwimmerList({ state, swimmers, onEdit }: ListProps) {
  return swimmersByGender(swimmers).map((group) => (
    <section key={group.label} className="border-t border-border first:border-t-0">
      <h2 className={bandClass}>
        <span className="flex-1">{group.label}</span>
        <span className="tabular-nums">{group.count}</span>
      </h2>
      <ul>
        {group.rows.map((s) => (
          <li key={s.athleteId}>
            <button type="button" onClick={() => onEdit(s.athleteId)} className={`${rowClass} flex-col gap-1.5 py-2.5 md:flex-row md:gap-4`}>
              <span className="flex w-full shrink-0 items-center self-start font-medium md:w-52">
                <span className={`truncate ${s.scratched ? "text-foreground-tertiary line-through" : "text-foreground"}`}>{s.name}</span>
                <TeamPillToneFor settings={state.settings} team={s.team} />
              </span>
              {/* One width for every entry, so they line up and a longer row is more events. */}
              <span className="grid w-full min-w-0 flex-1 grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-x-3 gap-y-2 md:grid-cols-[repeat(auto-fill,7.75rem)]">
                {swimmerEntries(state, s).map((entry) => (
                  <span key={entry.event.id} className="flex min-w-0 flex-col">
                    <span className={`text-xs ${entry.scratched ? "text-foreground-tertiary line-through" : "text-foreground-secondary"}`}>
                      {entry.shortName}
                    </span>
                    <span className="relative self-start">
                      <EntryTimes entry={entry} />
                      {entry.check ? <HoverDetail label={entry.check} /> : null}
                    </span>
                  </span>
                ))}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  ))
}

function EventList({ state, swimmers, onEdit }: ListProps) {
  return entriesByEvent(state, swimmers).map(({ event, rows, count }) => (
    <section key={event.id} className="border-t border-border first:border-t-0">
      <h2 className={bandClass}>
        <EventBadge number={event.number} />
        <span className="min-w-0 flex-1 truncate">{intrasquadEventName(event)}</span>
        <span className="tabular-nums">{count}</span>
      </h2>
      {/* Fastest first, across and then down. */}
      <ul className="grid grid-cols-2 border-t border-border p-1 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {rows.map((entry) => (
          <li key={entry.swimmer.athleteId} className="min-w-0">
            <button
              type="button"
              onClick={() => onEdit(entry.swimmer.athleteId)}
              className="flex h-full w-full flex-col rounded-lg px-3 py-1.5 text-left text-sm transition-colors hover:bg-background-hover"
            >
              <span className="flex w-full min-w-0 items-center">
                <span className={`truncate ${entry.scratched ? "text-foreground-tertiary line-through" : "text-foreground"}`}>
                  {entry.swimmer.name}
                </span>
                <TeamPillToneFor settings={state.settings} team={entry.swimmer.team} />
              </span>
              <span className="flex flex-wrap items-baseline gap-x-2">
                <EntryTimes entry={entry} />
                {entry.check ? <span className="text-xs tabular-nums text-warning-text">{entry.check}</span> : null}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  ))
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
  const [picked, setPicked] = useState<TypedTimes>(() =>
    typedTimes(events, (swimmer?.entries ?? []).map((e) => ({ ...e, seedMs: entrySeed(swimmer!, e.eventId) })))
  )
  const [error, setError] = useState<string | null>(null)
  // Whether the page's latest error came from this dialog.
  const [failed, setFailed] = useState(false)
  const bests = state.bests[athleteId] ?? {}

  async function save() {
    const read = readTyped(events, picked, false)
    if ("error" in read) return setError(read.error)
    await act({ type: "saveSwimmer", athleteId, entries: read.entries })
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
          const setTimes = (values: string[]) => setPicked((prev) => ({ ...prev, [event.id]: values }))
          return (
            <li key={event.id} className="border-t border-border first:border-t-0">
              <div className="flex min-h-12 flex-wrap items-center gap-x-3">
                <label className="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-sm text-foreground">
                  <Checkbox
                    checked={on}
                    disabled={state.heatSheetFinal && Boolean(entry)}
                    onChange={() => setPicked((prev) => toggleTyped(events, prev, event))}
                  />
                  <EventBadge number={event.number} />
                  <span className={`truncate ${entry?.scratched ? "line-through" : ""}`}>{intrasquadEntryName(event)}</span>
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
                  <EventTime event={event} values={picked[event.id]} known={{ bests }} onChange={setTimes} />
                ) : null}
              </div>
              {on && event.isRelay ? (
                <RelayTimes event={event} values={picked[event.id]} known={{ bests }} onChange={setTimes} />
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
  const { signupsOpen, signupClosesAt, maxEvents, maxRelays } = state.settings
  const [open, setOpen] = useState(signupsOpen)
  const [confirming, setConfirming] = useState(false)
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

  async function save() {
    const saved = await run({
      type: "settings",
      // Only when it changes: opening them clears the event order.
      ...(open === signupsOpen ? {} : { signupsOpen: open }),
      signupClosesAt: date ? zonedTimeToUtc(date, time || "23:59", state.timeZone).toISOString() : null,
      maxEvents: limit(events),
      maxRelays: limit(relays),
    })
    if (saved) onClose()
  }

  if (confirming) {
    return (
      <ConfirmModal
        title="Open sign-ups and clear the event order?"
        confirmLabel="Open Sign-Ups"
        pending={pending}
        onClose={() => setConfirming(false)}
        onConfirm={() => void save()}
      />
    )
  }
  return (
    <Modal
      open
      onClose={onClose}
      closeDisabled={pending}
      maxWidth="sm"
      title="Sign-Up Settings"
      onSubmit={(e) => {
        e.preventDefault()
        if (open && !signupsOpen && state.eventsOrdered) setConfirming(true)
        else void save()
      }}
      footer={<DialogActions onCancel={onClose} submitLabel="Save" pending={pending} />}
    >
      <div className="flex items-center justify-between gap-3 text-sm font-medium text-foreground">
        Sign-Ups Open
        <button
          type="button"
          role="switch"
          aria-checked={open}
          aria-label="Sign-Ups Open"
          disabled={pending || (!open && state.events.length === 0)}
          onClick={() => setOpen(!open)}
          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
            open ? "bg-primary" : "bg-fill-secondary"
          }`}
        >
          <span
            className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full shadow transition-transform ${
              open ? "translate-x-5 bg-background" : "translate-x-0 bg-primary"
            }`}
          />
        </button>
      </div>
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
