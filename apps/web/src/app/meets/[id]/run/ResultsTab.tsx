"use client"

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import { AppIcon } from "@/components/ui/AppIcon"
import { FormError, SelectField } from "@/components/ui/FormFields"
import { useUnsavedChangesGuard } from "@/lib/use-unsaved-changes-guard"
import { formatTime } from "@/lib/utils"
import { formatPoints, intrasquadEventName, parseTypedTime, type IntrasquadEventItem } from "@swimbuzz/shared"
import { cardClass, Empty, EventBadge, EventTitle, IconAction, primaryButtonClass, secondaryButtonClass, TeamPillToneFor, type RunProps } from "./ui"
import {
  eventLanes,
  heatCount,
  type LaneRow,
  MAX_WATCHES,
  officialTime,
  postedTotals,
  splitDistances,
  splitIntervals,
  watchesDisagree,
} from "@swimbuzz/shared/intrasquad"

const isIn = (row: LaneRow) => row.timeMs != null || row.status != null
/** Watches too far apart, maybe a typo. */
const needsLook = (row: LaneRow) => !row.status && !row.staffSet && watchesDisagree(row.watchMs)

export default function ResultsTab(props: RunProps) {
  const { state, run, pending, goTo } = props
  const events = state.events.map((event) => {
    const rows = eventLanes(state, event)
    return { event, rows, heats: heatCount(state, event, rows) }
  }).filter((e) => e.rows.length > 0)
  // Pick up at the first heat still missing a time.
  const [at, setAt] = useState(() => {
    for (const [index, { rows }] of events.entries()) {
      const open = rows.find((r) => !isIn(r))
      if (open) return { index, heat: open.heat }
    }
    return { index: 0, heat: 1 }
  })
  const [dirty, setDirty] = useState(false)
  /** Straight on from the last heat typed in, so its first box is ready to type in. Never on just opening one to look. */
  const [typing, setTyping] = useState(false)
  useUnsavedChangesGuard(dirty)

  if (!state.heatSheetFinal) {
    return (
      <Empty
        action={
          <button type="button" onClick={() => goTo("program")} className={primaryButtonClass}>
            Go to Program
          </button>
        }
      >
        Finalize the program first.
      </Empty>
    )
  }
  const current = events[at.index]
  if (!current) return <Empty>No entries.</Empty>
  const { event, rows, heats } = current
  const totals = postedTotals(state).combined

  function go(next: { index: number; heat: number }) {
    if (dirty && !window.confirm("Leave without saving this heat?")) return
    setDirty(false)
    setTyping(false)
    setAt(next)
  }
  const previous =
    at.heat > 1 ? { ...at, heat: at.heat - 1 } : at.index > 0 ? { index: at.index - 1, heat: events[at.index - 1].heats } : null
  const next = at.heat < heats ? { ...at, heat: at.heat + 1 } : at.index < events.length - 1 ? { index: at.index + 1, heat: 1 } : null
  const lanes = rows.filter((r) => r.heat === at.heat)

  const ready = !dirty && rows.every(isIn)

  const scores = (
    <div className="flex items-center gap-4">
      {([1, 2] as const).map((team) => (
        <span key={team} className="flex items-center gap-1.5 text-sm font-semibold tabular-nums text-foreground">
          <TeamPillToneFor settings={state.settings} team={team} className="" />
          {formatPoints(totals[team - 1])}
        </span>
      ))}
    </div>
  )

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
      {/* Every event and how far along it is; a dropdown where there's no room beside the heat. */}
      <nav aria-label="Events" className={`${cardClass} max-lg:hidden`}>
        <div className="px-4 py-3">{scores}</div>
        <ol>
          {events.map((e, index) => {
            const entered = e.rows.filter(isIn).length
            const look = e.rows.some(needsLook)
            return (
              <li key={e.event.id} className="border-t border-border">
                <button
                  type="button"
                  aria-current={index === at.index ? "step" : undefined}
                  disabled={pending}
                  onClick={() => index !== at.index && go({ index, heat: (e.rows.find((r) => !isIn(r)) ?? e.rows.find(needsLook))?.heat ?? 1 })}
                  className={`flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm transition-colors ${
                    index === at.index ? "bg-primary-bg text-accent" : "text-foreground hover:bg-background-hover"
                  }`}
                >
                  <EventBadge number={e.event.number} />
                  <span className="min-w-0 flex-1 truncate font-medium">{intrasquadEventName(e.event)}</span>
                  {e.event.posted ? (
                    <AppIcon name="check" aria-label="Posted" className={`h-4 w-4 shrink-0 ${look ? "text-warning-text" : "text-success-text"}`} />
                  ) : entered > 0 ? (
                    <span className={`shrink-0 text-xs tabular-nums ${look ? "text-warning-text" : "text-foreground-secondary"}`}>
                      {entered}/{e.rows.length}
                    </span>
                  ) : null}
                </button>
              </li>
            )
          })}
        </ol>
      </nav>

      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 lg:hidden">
          <div className="w-64 max-w-full">
            <SelectField
              ariaLabel="Event"
              value={event.id}
              onChange={(id) => go({ index: events.findIndex((e) => e.event.id === id), heat: 1 })}
              options={events.map((e) => ({
                value: e.event.id,
                label: `${e.event.number}. ${intrasquadEventName(e.event)}${e.event.posted ? " ✓" : ""}`,
              }))}
            />
          </div>
          {scores}
        </div>

        <section className={cardClass}>
          <EventTitle event={event}>
            <IconAction icon="chevronLeft" label="Previous Heat" disabled={!previous || pending} onClick={() => previous && go(previous)} />
            <span className="text-sm tabular-nums text-foreground-secondary">
              Heat {at.heat} of {heats}
            </span>
            <IconAction icon="chevronRight" label="Next Heat" disabled={!next || pending} onClick={() => next && go(next)} />
          </EventTitle>
          <HeatForm
            key={`${event.id}-${at.heat}`}
            {...props}
            event={event}
            heat={at.heat}
            rows={lanes}
            focusFirst={typing}
            onDirty={setDirty}
            onSaved={() => {
              setDirty(false)
              // On to the next heat, but stop at an event's end to post it.
              if (at.heat < heats) {
                setTyping(true)
                setAt({ ...at, heat: at.heat + 1 })
              }
            }}
            // One gold button at a time: post once every time is in, save until then.
            saveClass={ready ? secondaryButtonClass : primaryButtonClass}
          >
            {event.posted ? (
              <button type="button" disabled={pending} onClick={() => run({ type: "postEvent", eventId: event.id, posted: false })} className={secondaryButtonClass}>
                Unpost
              </button>
            ) : (
              <button
                type="button"
                disabled={pending || !ready}
                onClick={async () => {
                  if ((await run({ type: "postEvent", eventId: event.id, posted: true })) && at.index < events.length - 1) {
                    setTyping(true)
                    setAt({ index: at.index + 1, heat: 1 })
                  }
                }}
                className={ready ? primaryButtonClass : secondaryButtonClass}
              >
                Post Event {event.number}
              </button>
            )}
          </HeatForm>
        </section>
      </div>
    </div>
  )
}

type LaneDraft = { watches: string[]; splits: string[]; status: "" | "NS" | "DQ" }

function laneDraft(row: LaneRow, marks: number): LaneDraft {
  const text = (ms: number | undefined) => (ms != null ? formatTime(ms) : "")
  return {
    watches: Array.from({ length: MAX_WATCHES }, (_, i) => text(row.watchMs[i])),
    splits: Array.from({ length: marks }, (_, i) => text(row.splitMs[i])),
    status: row.status ?? "",
  }
}

function HeatForm({
  state,
  run,
  pending,
  event,
  heat,
  rows,
  focusFirst,
  onDirty,
  onSaved,
  saveClass,
  children,
}: RunProps & {
  event: IntrasquadEventItem
  heat: number
  rows: LaneRow[]
  /** Start in the first box. */
  focusFirst: boolean
  onDirty: (dirty: boolean) => void
  onSaved: () => void
  saveClass: string
  /** More buttons after Save Heat. */
  children: ReactNode
}) {
  const marks = state.settings.splits ? splitDistances(event.event, event.isRelay) : []
  // Only the lanes changed here: the others fill in as their timers type.
  const [changed, setChanged] = useState<Record<number, LaneDraft>>({})
  const drafts = rows.map((row) => changed[row.lane] ?? laneDraft(row, marks.length))
  const [error, setError] = useState<string | null>(null)
  const form = useRef<HTMLFormElement>(null)

  function update(index: number, change: (draft: LaneDraft) => LaneDraft) {
    const { lane } = rows[index]
    const shown = drafts[index]
    setChanged((prev) => ({ ...prev, [lane]: change(prev[lane] ?? shown) }))
    onDirty(true)
  }

  /** Enter moves to the next box, and saves from the last. */
  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return
    e.preventDefault()
    const boxes = [...(form.current?.querySelectorAll<HTMLInputElement>("input[data-time]:not(:disabled)") ?? [])]
    const next = boxes[boxes.indexOf(e.currentTarget) + 1]
    if (next) {
      next.focus()
      next.select()
    } else {
      void save()
    }
  }

  async function save() {
    const lanes = []
    for (const [i, draft] of drafts.entries()) {
      const { lane } = rows[i]
      if (!(lane in changed)) continue
      const read = (texts: string[]) => texts.filter((t) => t.trim()).map(parseTypedTime)
      const watchMs = draft.status === "NS" ? [] : read(draft.watches)
      const splitMs = draft.status === "NS" ? [] : read(draft.splits)
      if (watchMs.includes(null) || splitMs.includes(null)) return setError(`Check lane ${lane}'s times`)
      const finish = officialTime(watchMs as number[])
      if (splitMs.length > 0 && (finish == null || !splitIntervals(splitMs as number[], finish, marks.length))) {
        return setError(`Check lane ${lane}'s splits`)
      }
      lanes.push({ lane, watchMs: watchMs as number[], splitMs: splitMs as number[], status: draft.status || null })
    }
    setError(null)
    if (lanes.length > 0) {
      if (!(await run({ type: "saveTimes", eventId: event.id, heat, lanes }))) return
      setChanged({})
    }
    onSaved()
  }

  const boxClass =
    "h-9 w-20 rounded-lg sm:w-[5.5rem] border border-border bg-background px-2 text-right font-mono text-sm tabular-nums text-foreground outline-none transition-[border-color,box-shadow] placeholder:text-foreground-quaternary disabled:opacity-40"

  return (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      {rows.length === 0 ? <p className="border-t border-border px-4 py-6 text-center text-sm text-foreground-secondary">Empty heat</p> : null}
      {rows.map((row, i) => {
        const draft = drafts[i]
        const watchMs = draft.watches.map(parseTypedTime).filter((ms): ms is number => ms != null)
        const official = officialTime(watchMs)
        const invalid = (text: string) => Boolean(text.trim()) && parseTypedTime(text) == null
        const input = (kind: "watches" | "splits", index: number, label: string, placeholder: string) => (
          <input
            key={`${kind}${index}`}
            data-time
            type="text"
            inputMode="decimal"
            autoComplete="off"
            autoFocus={focusFirst && i === 0 && index === 0 && (kind === "splits" || marks.length === 0)}
            aria-label={`Lane ${row.lane} ${label}`}
            aria-invalid={invalid(draft[kind][index])}
            placeholder={placeholder}
            disabled={draft.status === "NS"}
            value={draft[kind][index]}
            onKeyDown={onKeyDown}
            onChange={(e) => update(i, (d) => ({ ...d, [kind]: d[kind].map((t, x) => (x === index ? e.target.value : t)) }))}
            onBlur={() => {
              const ms = parseTypedTime(draft[kind][index])
              // "2834" reads back as 28.34 once you leave the box.
              if (ms != null && formatTime(ms) !== draft[kind][index]) {
                update(i, (d) => ({ ...d, [kind]: d[kind].map((t, y) => (y === index ? formatTime(ms) : t)) }))
              }
            }}
            className={`${boxClass} ${invalid(draft[kind][index]) ? "!border-error" : ""}`}
          />
        )
        return (
          <div key={row.lane} className="flex flex-wrap items-center gap-x-2 gap-y-2 border-t border-border px-4 py-2 sm:gap-x-3">
            <span className="w-4 text-right text-sm font-medium tabular-nums text-accent">{row.lane}</span>
            <span className="flex min-w-40 flex-1 items-center text-sm text-foreground max-sm:basis-[80%]">
              <span className="truncate">{row.entry.name}</span>
              {event.isRelay ? null : <TeamPillToneFor settings={state.settings} team={row.entry.team} />}
            </span>
            <span className="flex flex-wrap items-center gap-2">
              {marks.map((mark, m) => input("splits", m, `split at ${mark}`, String(mark)))}
              {draft.watches.map((_, w) => input("watches", w, `watch ${w + 1}`, `Watch ${w + 1}`))}
            </span>
            <span
              className={`w-14 text-right text-sm font-semibold sm:w-16 tabular-nums ${watchesDisagree(watchMs) ? "text-warning-text" : "text-foreground"}`}
            >
              {draft.status || (official != null ? formatTime(official) : "")}
            </span>
            <span className="flex max-sm:ml-auto">
              {(["NS", "DQ"] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  aria-pressed={draft.status === status}
                  aria-label={`Lane ${row.lane} ${status === "NS" ? "no show" : "disqualified"}`}
                  onClick={() => update(i, (d) => ({ ...d, status: d.status === status ? "" : status }))}
                  className={`rounded-lg px-1.5 py-1.5 text-xs font-semibold sm:px-2 transition-colors ${
                    draft.status === status ? "bg-error-bg text-error" : "text-foreground-tertiary hover:bg-background-hover hover:text-foreground"
                  }`}
                >
                  {status}
                </button>
              ))}
            </span>
          </div>
        )
      })}
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-4 py-3">
        <div className="flex-1">
          <FormError>{error}</FormError>
        </div>
        <button type="submit" disabled={pending} className={saveClass}>
          Save Heat
        </button>
        {children}
      </div>
    </form>
  )
}
