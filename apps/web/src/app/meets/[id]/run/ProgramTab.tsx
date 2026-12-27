"use client"

import { useMemo, useState } from "react"
import { AppIcon } from "@/components/ui/AppIcon"
import SpinnerScreen from "@/components/ui/SpinnerScreen"
import FilePreviewButton from "@/components/ui/FilePreview"
import HoverDetail from "@/components/ui/HoverDetail"
import HeatsGrid from "./HeatsGrid"
import { cardClass, ConfirmModal, Empty, EventBadge, IconAction, primaryButtonClass, secondaryButtonClass, type RunProps } from "./ui"
import { useDragOrder } from "./use-drag-order"
import { useOrderOptimal } from "./use-order-optimal"
import { intrasquadEventName, type IntrasquadEventItem } from "@swimbuzz/shared"
import {
  BREAK_MINUTES,
  BREAK_REST_MINUTES,
  movedEventIds,
  programOf,
  type BreakSuggestion,
} from "@swimbuzz/shared/intrasquad"

const PRINTS = [
  { kind: "psych", label: "Psych Sheet", icon: "psych" },
  { kind: "heats", label: "Heat Sheet", icon: "heat" },
  { kind: "timers", label: "Timer Sheets", icon: "stopwatch" },
] as const

const smallButtonClass =
  "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50"

export default function ProgramTab({ state, run, pending, saving, goTo }: RunProps) {
  const [confirming, setConfirming] = useState<"close" | "optimize" | "finalize" | null>(null)
  const [ordering, setOrdering] = useState(false)
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const program = useMemo(() => programOf(state), [state])
  const optimal = useOrderOptimal(state)
  const { drag, rowRef, handleProps } = useDragOrder(
    program.map(({ event }) => event.id),
    (id, to) => void run({ type: "orderEvents", eventIds: movedEventIds(state, id, to) })
  )
  if (!program.some((e) => e.rows.length > 0)) {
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
    setConfirming(null)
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
            onClick={() => (state.settings.signupsOpen ? setConfirming("close") : void makeOrder())}
            className={primaryButtonClass}
          >
            Make Event Order
          </button>
        </div>
        {confirming ? (
          <ConfirmModal
            title="Close sign-ups and make the event order?"
            confirmLabel="Make Order"
            pending={pending}
            onClose={() => setConfirming(null)}
            onConfirm={makeOrder}
          />
        ) : null}
      </>
    )
  }
  const names = new Map(state.swimmers.map((s) => [s.athleteId, s.name]))
  const started = state.lanes.some((l) => l.watchMs.length > 0 || l.status)
  const final = state.heatSheetFinal
  const hasBreaks = program.some(({ event }) => event.breakMinutes)
  const dragFrom = program.findIndex(({ event }) => event.id === drag?.id)

  function toggle(id: string) {
    const next = new Set(open)
    if (!next.delete(id)) next.add(id)
    setOpen(next)
  }

  const setBreak = (eventId: string, minutes: number | null) => run({ type: "setBreak", eventId, minutes })

  /** What's between an event and the next: a break, one suggested, or a place to add one. */
  function between(event: IntrasquadEventItem, suggestion: BreakSuggestion | null) {
    if (event.breakMinutes) {
      return (
        <div className="flex min-h-10 items-center justify-between border-y border-border bg-background-hover pl-4 pr-2">
          <span className="text-sm font-medium text-accent">{event.breakMinutes} Min Break</span>
          {started ? null : (
            <IconAction icon="x" label="Remove Break" disabled={pending} onClick={() => setBreak(event.id, null)} />
          )}
        </div>
      )
    }
    if (started) return <div className="border-t border-border" />
    if (suggestion) {
      const { swimmers } = suggestion
      return (
        <div className="flex min-h-11 items-center gap-2 border-y border-border bg-primary-bg py-1.5 pl-4 pr-2">
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 text-sm">
            <span className="font-medium text-accent">Suggested {BREAK_MINUTES} Min Break</span>
            <span className="text-xs tabular-nums text-foreground-secondary">
              {swimmers} {swimmers === 1 ? "swimmer" : "swimmers"} under {BREAK_REST_MINUTES} min rest
            </span>
          </span>
          <button
            type="button"
            disabled={pending}
            onClick={() => setBreak(event.id, 0)}
            className={`${smallButtonClass} border-border bg-background text-foreground hover:bg-background-hover`}
          >
            Reject
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => setBreak(event.id, BREAK_MINUTES)}
            className={`${smallButtonClass} border-primary bg-primary-bg text-accent hover:bg-primary-bg-hover`}
          >
            Accept
          </button>
        </div>
      )
    }
    return (
      <div className="relative h-px bg-border">
        <button
          type="button"
          aria-label={`Add Break after Event ${event.number}`}
          disabled={pending}
          onClick={() => setBreak(event.id, BREAK_MINUTES)}
          className="absolute left-1/2 top-1/2 z-[1] inline-flex size-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-background text-foreground-tertiary transition-colors hover:bg-background-hover hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
        >
          <AppIcon name="plus" className="h-3 w-3" />
          <HoverDetail label="Add Break" />
        </button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {PRINTS.filter(({ kind }) => kind !== "timers" || !state.settings.phoneTiming).map(({ kind, label, icon }) => (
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
            <AppIcon name={icon} className="h-4 w-4" />
            {label}
          </FilePreviewButton>
        ))}
        <div className="ml-auto flex gap-2">
          {final ? null : (
            <button
              type="button"
              disabled={pending || ordering || optimal !== false}
              onClick={() => setConfirming("optimize")}
              className={secondaryButtonClass}
            >
              <AppIcon name="play" className="h-4 w-4" />
              Optimize
            </button>
          )}
          {started ? null : (
            <button
              type="button"
              disabled={pending}
              onClick={() => (final ? run({ type: "finalizeHeats", final: false }) : setConfirming("finalize"))}
              className={final ? secondaryButtonClass : primaryButtonClass}
            >
              <AppIcon name={final ? "unlock" : "lock"} className="h-4 w-4" />
              {final ? "Reopen" : "Finalize"}
            </button>
          )}
        </div>
      </div>

      {ordering ? (
        spinner
      ) : (
        <ol className={cardClass}>
          {program.map((item, index) => {
            const { event, heats, suggestion } = item
            const expanded = heats > 0 && open.has(event.id)
            const landing = drag != null && drag.to === index && dragFrom !== index
            return (
              <li key={event.id}>
                <div className={`relative ${drag?.id === event.id ? "opacity-40" : ""}`}>
                  {landing ? (
                    <span
                      aria-hidden
                      className={`pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-primary ${dragFrom > index ? "top-0" : "bottom-0"}`}
                    />
                  ) : null}
                  <div ref={rowRef(event.id)} className="flex min-h-12 items-stretch transition-colors hover:bg-background-hover">
                    {final ? null : (
                      <button
                        type="button"
                        aria-label={`Move Event ${event.number}, ${intrasquadEventName(event)}`}
                        disabled={pending}
                        {...handleProps(event.id)}
                        className="relative flex w-9 shrink-0 cursor-grab touch-none select-none items-center justify-center text-foreground-tertiary transition-colors hover:text-foreground active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <AppIcon name="grip" className="h-4 w-4" />
                        {drag ? null : <HoverDetail label="Move" />}
                      </button>
                    )}
                    <button
                      type="button"
                      aria-expanded={expanded}
                      disabled={heats === 0}
                      onClick={() => toggle(event.id)}
                      className={`flex min-w-0 flex-1 items-center gap-2.5 text-left ${final ? "pl-4" : ""}`}
                    >
                      <EventBadge number={event.number} />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{intrasquadEventName(event)}</span>
                      <span className="whitespace-nowrap text-sm tabular-nums text-foreground-tertiary">
                        {heats === 0 ? "No relays yet" : `${heats} ${heats === 1 ? "heat" : "heats"}`}
                      </span>
                      <AppIcon
                        name="chevronDown"
                        className={`mr-4 h-4 w-4 shrink-0 text-foreground-tertiary transition-transform ${expanded ? "rotate-180" : ""} ${heats === 0 ? "invisible" : ""}`}
                      />
                    </button>
                  </div>
                  {expanded ? <HeatsGrid item={item} names={names} state={state} run={run} pending={pending} /> : null}
                </div>
                {index < program.length - 1 ? between(event, suggestion) : null}
              </li>
            )
          })}
        </ol>
      )}

      {confirming === "optimize" ? (
        <ConfirmModal
          title={hasBreaks ? "Optimize the event order and clear breaks?" : "Optimize the event order?"}
          confirmLabel="Optimize"
          pending={pending}
          onClose={() => setConfirming(null)}
          onConfirm={makeOrder}
        />
      ) : confirming === "finalize" ? (
        <ConfirmModal
          title="Finalize and post the meet program?"
          confirmLabel="Finalize"
          pending={pending}
          onClose={() => setConfirming(null)}
          onConfirm={async () => {
            await run({ type: "finalizeHeats", final: true })
            setConfirming(null)
          }}
        />
      ) : null}
    </div>
  )
}
