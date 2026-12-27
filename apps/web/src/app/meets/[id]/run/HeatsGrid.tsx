"use client"

import { useState } from "react"
import { TeamPillToneFor, type RunProps } from "./ui"
import { entryTime, type ProgramEvent } from "@swimbuzz/shared/intrasquad"

type Spot = { heat: number; lane: number }

/** An event's heats. Two lanes pressed one after the other trade swimmers. */
export default function HeatsGrid({
  item: { event, rows, heats },
  names,
  state,
  run,
  pending,
}: Pick<RunProps, "state" | "run" | "pending"> & { item: ProgramEvent; names: ReadonlyMap<string, string> }) {
  const [picked, setPicked] = useState<Spot | null>(null)

  /** First tap picks a swimmer up, the second puts them down. */
  function tap(spot: Spot, filled: boolean) {
    if (!picked) return setPicked(filled ? spot : null)
    setPicked(null)
    if (picked.heat === spot.heat && picked.lane === spot.lane) return
    void run({ type: "moveLane", eventId: event.id, from: picked, to: spot })
  }

  return (
    <div
      className={
        heats % 3 === 0
          ? "grid md:grid-cols-2 lg:grid-cols-3 lg:[&>:not(:nth-child(3n))]:border-r"
          : heats > 1
            ? "grid lg:grid-cols-2 lg:[&>:nth-child(odd)]:border-r"
            : ""
      }
    >
      {Array.from({ length: heats }, (_, i) => i + 1).map((heat) => (
        <div key={heat} className="border-t border-border pb-1">
          <h3 className="px-4 pb-1 pt-2.5 text-xs font-medium text-foreground-tertiary">
            Heat {heat} of {heats}
          </h3>
          {state.settings.lanes.map((lane) => {
            const row = rows.find((r) => r.heat === heat && r.lane === lane)
            const on = picked?.heat === heat && picked.lane === lane
            return (
              <button
                key={lane}
                type="button"
                disabled={event.posted || pending || (!row && !picked)}
                aria-pressed={on}
                aria-label={`Heat ${heat}, lane ${lane}${row ? `, ${row.entry.name}` : ", empty"}`}
                onClick={() => tap({ heat, lane }, Boolean(row))}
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
  )
}
