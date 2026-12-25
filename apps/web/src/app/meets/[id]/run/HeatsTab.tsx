"use client"

import { Fragment, useMemo, useState } from "react"
import SpinnerScreen from "@/components/ui/SpinnerScreen"
import FilePreviewButton from "@/components/ui/FilePreview"
import { cardClass, ConfirmModal, Empty, EventTitle, IconAction, primaryButtonClass, secondaryButtonClass, TeamPillToneFor, type RunProps } from "./ui"
import {
  BREAK_MINUTES,
  entryTime,
  eventLanes,
  heatCount,
  orderInput,
  SHORT_REST_MINUTES,
  shortRests,
  suggestBreaks,
  swumEvents,
} from "@swimbuzz/shared/intrasquad"

const PRINTS = [
  { kind: "psych", label: "Psych Sheet" },
  { kind: "heats", label: "Heat Sheet" },
  { kind: "timers", label: "Timer Sheets" },
] as const

type Spot = { eventId: string; heat: number; lane: number }

export default function HeatsTab({ state, run, pending, saving, goTo }: RunProps) {
  const [picked, setPicked] = useState<Spot | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [closing, setClosing] = useState(false)
  const [ordering, setOrdering] = useState(false)
  const { rest, breaks } = useMemo(() => {
    const order = orderInput(state)
    return { rest: shortRests(order), breaks: suggestBreaks(order) }
  }, [state])
  const events = swumEvents(state).map((event) => {
    const rows = eventLanes(state, event)
    return { event, rows, heats: heatCount(state, event, rows) }
  })
  if (!events.some((e) => e.rows.length > 0)) {
    return (
      <Empty
        action={
          <button type="button" onClick={() => goTo("entries")} className={primaryButtonClass}>
            Go to Entries
          </button>
        }
      >
        No entries yet.
      </Empty>
    )
  }

  async function makeOrder() {
    setClosing(false)
    setPicked(null)
    setOrdering(true)
    await run({ type: "makeOrder" })
    setOrdering(false)
  }

  const spinner = <SpinnerScreen label="Making event order…" className="min-h-72 rounded-lg border border-border bg-background" />
  if (!state.eventsOrdered) {
    if (ordering) return spinner
    return (
      <>
        <div className={`${cardClass} flex justify-center px-4 py-10`}>
          <button
            type="button"
            disabled={pending}
            onClick={() => (state.settings.signupsOpen ? setClosing(true) : void makeOrder())}
            className={primaryButtonClass}
          >
            Make Event Order
          </button>
        </div>
        {closing ? (
          <ConfirmModal
            title="Close sign-ups and make the event order?"
            confirmLabel="Make Order"
            pending={pending}
            onClose={() => setClosing(false)}
            onConfirm={makeOrder}
          />
        ) : null}
      </>
    )
  }
  const shown = events.filter(({ heats }) => heats > 0)
  const names = new Map(state.swimmers.map((s) => [s.athleteId, s.name]))
  const started = state.lanes.some((l) => l.watchMs.length > 0 || l.status)
  const { lanes } = state.settings

  /** First tap picks a swimmer up, the second puts them down. */
  function tap(spot: Spot, filled: boolean) {
    if (!picked || picked.eventId !== spot.eventId) return setPicked(filled ? spot : null)
    setPicked(null)
    if (picked.heat === spot.heat && picked.lane === spot.lane) return
    void run({ type: "moveLane", eventId: spot.eventId, from: picked, to: spot })
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {PRINTS.filter(({ kind }) => kind !== "timers" || !state.settings.phoneTiming).map(({ kind, label }) => (
          <FilePreviewButton
            // A new preview after every change, never a cached one.
            key={kind}
            url={`/api/meets/${state.meetId}/intrasquad/pdf?kind=${kind}`}
            title={label}
            forcePdf
            // The sheet comes from what's saved.
            disabled={saving}
            className={secondaryButtonClass}
          >
            {label}
          </FilePreviewButton>
        ))}
        {state.heatSheetFinal ? null : (
          <button type="button" disabled={pending} onClick={makeOrder} className={secondaryButtonClass}>
            Remake Event Order
          </button>
        )}
        {started ? null : (
          <button
            type="button"
            disabled={pending}
            onClick={() => (state.heatSheetFinal ? run({ type: "finalizeHeats", final: false }) : setConfirming(true))}
            className={`${state.heatSheetFinal ? secondaryButtonClass : primaryButtonClass} sm:ml-auto`}
          >
            {state.heatSheetFinal ? "Reopen Heats" : "Finalize Heat Sheet"}
          </button>
        )}
      </div>

      {ordering ? (
        spinner
      ) : (
        <>
          {rest.length > 0 && !started ? (
            <p className="text-sm text-foreground-secondary">
              Under {SHORT_REST_MINUTES} min rest:{" "}
              <span className="text-warning-text">
                {rest.map(({ swimmer, minutes }) => `${names.get(swimmer)} (${minutes < 1 ? "<1" : minutes} min)`).join(", ")}
              </span>
            </p>
          ) : null}

          {breaks.length > 0 && !started ? (
            <section className={cardClass}>
              <h2 className="px-4 py-3 text-xs font-semibold uppercase tracking-[0.16em] text-accent">Suggested Breaks</h2>
              {breaks.map(({ afterEventId, swimmers }) => {
                const event = state.events.find((e) => e.id === afterEventId)!
                return (
                  <div key={afterEventId} className="flex items-center gap-3 border-t border-border py-2 pl-4 pr-2 text-sm">
                    <span className="min-w-0 flex-1 text-foreground">
                      {BREAK_MINUTES} min after Event {event.number}
                    </span>
                    <span className="tabular-nums text-foreground-secondary">
                      {swimmers} swimmers under {SHORT_REST_MINUTES} min rest
                    </span>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() =>
                        run({ type: "setBreak", eventId: afterEventId, minutes: (event.breakMinutes ?? 0) + BREAK_MINUTES })
                      }
                      className={secondaryButtonClass}
                    >
                      Add
                    </button>
                  </div>
                )
              })}
            </section>
          ) : null}

          {shown.map(({ event, rows, heats }, index) => (
            <Fragment key={event.id}>
              <section className={cardClass}>
                <EventTitle event={event} />
                <div className={
                    heats % 3 === 0
                      ? "grid md:grid-cols-2 lg:grid-cols-3 lg:[&>:not(:nth-child(3n))]:border-r"
                      : heats > 1
                        ? "grid lg:grid-cols-2 lg:[&>:nth-child(odd)]:border-r"
                        : ""
                  }>
                  {Array.from({ length: heats }, (_, i) => i + 1).map((heat) => (
                    <div key={heat} className="border-t border-border pb-1">
                      <h3 className="px-4 pb-1 pt-2.5 text-xs font-medium text-foreground-tertiary">
                        Heat {heat} of {heats}
                      </h3>
                      {lanes.map((lane) => {
                        const row = rows.find((r) => r.heat === heat && r.lane === lane)
                        const on = picked?.eventId === event.id && picked.heat === heat && picked.lane === lane
                        return (
                          <button
                            key={lane}
                            type="button"
                            disabled={event.posted || pending || (!row && picked?.eventId !== event.id)}
                            aria-pressed={on}
                            aria-label={`Heat ${heat}, lane ${lane}${row ? `, ${row.entry.name}` : ", empty"}`}
                            onClick={() => tap({ eventId: event.id, heat, lane }, Boolean(row))}
                            className={`flex min-h-8 w-full items-center gap-3 px-4 py-1 text-left text-sm transition-colors ${
                              on ? "bg-primary-bg" : "enabled:hover:bg-background-hover"
                            }`}
                          >
                            <span className="w-4 text-right font-medium tabular-nums text-accent">{lane}</span>
                            {row ? (
                              <>
                                <span className="flex min-w-0 flex-1 items-center text-foreground">
                                  <span className={row.entry.relay ? "min-w-16 shrink-0" : "truncate"}>{row.entry.name}</span>
                                  {row.entry.relay ? (
                                    <span className="ml-3 truncate text-xs text-foreground-secondary">
                                      {row.entry.relay.legs.map((id) => names.get(id)).join(", ")}
                                    </span>
                                  ) : null}
                                  {event.isRelay ? null : <TeamPillToneFor settings={state.settings} team={row.entry.team} />}
                                </span>
                                <span className="tabular-nums text-foreground-secondary">{entryTime(row.entry)}</span>
                              </>
                            ) : null}
                          </button>
                        )
                      })}
                    </div>
                  ))}
                </div>
              </section>
              {event.breakMinutes && index < shown.length - 1 ? (
                <div className={`${cardClass} flex min-h-11 items-center justify-between py-1 pl-4 pr-2`}>
                  <span className="text-sm font-medium text-accent">{event.breakMinutes} Min Break</span>
                  {started ? null : (
                    <IconAction
                      icon="x"
                      label="Remove Break"
                      disabled={pending}
                      onClick={() => run({ type: "setBreak", eventId: event.id, minutes: null })}
                    />
                  )}
                </div>
              ) : null}
            </Fragment>
          ))}
        </>
      )}

      {confirming ? (
        <ConfirmModal
          title="Finalize and post the heat sheet?"
          confirmLabel="Finalize"
          pending={pending}
          onClose={() => setConfirming(false)}
          onConfirm={async () => {
            await run({ type: "finalizeHeats", final: true })
            setConfirming(false)
          }}
        />
      ) : null}
    </div>
  )
}
