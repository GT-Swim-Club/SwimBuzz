"use client"

import { useState } from "react"
import {
  entriesDropped,
  EVENT_COLUMNS,
  eventNames,
  removeEventsQuestion,
  toggleEvents,
  type EventChange,
} from "@swimbuzz/shared/intrasquad"
import { cardClass, Checkbox, ConfirmModal, type RunProps } from "./ui"

const headingClass = "text-xs font-semibold uppercase tracking-[0.16em] text-accent"
const columnsClass = "grid grid-cols-[minmax(0,1fr)_4.5rem_6rem] pl-4 pr-1"

export default function EventsTab({ state, run, pending }: RunProps) {
  const [dropping, setDropping] = useState<EventChange | null>(null)
  const locked = state.heatSheetFinal
  const names = eventNames(state)

  function change(next: EventChange) {
    if (entriesDropped(state, next) > 0) setDropping(next)
    else void run({ type: "setEvents", ...next })
  }

  const row = (event: string) => (
    <div key={event} className={`${columnsClass} border-t border-border`}>
      <span className="flex min-w-0 items-center text-sm font-medium text-foreground">
        <span className="truncate">{event}</span>
      </span>
      {EVENT_COLUMNS.map(({ label: column, genders }) => {
        const offered = state.events.filter((e) => e.event === event && genders.some((g) => g === e.gender))
        return (
          <label key={column} className={`flex h-11 items-center justify-center transition-colors ${locked ? "" : "cursor-pointer hover:bg-background-hover"}`}>
            <span className="sr-only">{`${column} ${event}`}</span>
            <Checkbox
              checked={offered.length === genders.length}
              partial={offered.length > 0 && offered.length < genders.length}
              disabled={locked}
              onChange={() => change(toggleEvents(state, [event], genders))}
            />
          </label>
        )
      })}
    </div>
  )

  /** A card of events, in as many columns as it's given; one under the other on a narrow screen. */
  const picker = (label: string, columns: string[][]) => (
    <section className={cardClass}>
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5">
        {/* Just wide enough for three columns, the buttons go under the heading in both cards, so their rows line up. */}
        <h2 className={`${headingClass} mr-auto @min-[59rem]:@max-5xl:basis-full`}>{label}</h2>
        {locked ? null : EVENT_COLUMNS.map(({ label: column, genders }) => {
          const next = toggleEvents(state, columns.flat(), genders)
          return (
            <button
              key={column}
              type="button"
              onClick={() => change(next)}
              className="whitespace-nowrap rounded-md border border-border px-2 py-1 text-xs font-medium text-foreground transition-colors hover:bg-background-hover"
            >
              {next.add.length > 0 ? "All" : "Clear"} {column}
            </button>
          )
        })}
      </div>
      <div className={columns.length > 1 ? "grid @min-[59rem]:grid-cols-2" : ""}>
        {columns.map((events, i) => (
          <div key={i} className={i > 0 ? "border-border @min-[59rem]:border-l" : ""}>
            <div
              aria-hidden
              className={`${columnsClass} border-t border-border py-1.5 text-xs font-medium text-foreground-tertiary ${i > 0 ? "@max-[59rem]:hidden" : ""}`}
            >
              <span>Event</span>
              {EVENT_COLUMNS.map((column) => (
                <span key={column.label} className="whitespace-nowrap text-center">
                  {column.label}
                </span>
              ))}
            </div>
            {events.map(row)}
          </div>
        ))}
      </div>
    </section>
  )
  const half = Math.ceil(names.individual.length / 2)

  return (
    <div className="flex flex-col gap-4">
      {/* Three equal columns, two of them individual events, or one where they'd be too narrow. */}
      <div className="@container">
        <div className="grid items-start gap-4 @min-[59rem]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          {picker("Individual", [names.individual.slice(0, half), names.individual.slice(half)])}
          {picker("Relays", [names.relay])}
        </div>
      </div>
      {dropping ? (
        <ConfirmModal
          title={removeEventsQuestion(state, dropping)}
          confirmLabel="Remove"
          danger
          pending={pending}
          onClose={() => setDropping(null)}
          onConfirm={() => {
            setDropping(null)
            void run({ type: "setEvents", ...dropping })
          }}
        />
      ) : null}
    </div>
  )
}
