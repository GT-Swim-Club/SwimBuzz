"use client"

import { TimeInput } from "@/components/ui/FormFields"
import { formatTime } from "@/lib/utils"
import type { IntrasquadEventItem } from "@swimbuzz/shared"
import { entrySwims } from "@swimbuzz/shared/intrasquad"
import { pbButtonClass } from "./ui"

/** Times to fill in with a press, by event name. */
export type KnownTimes = { bests: Record<string, number>; lastSeason?: Record<string, number> }

/** A swim's time, with their best and last season's to fill it in with. On a phone those go under it. */
function EntryTime({
  swim,
  label,
  value,
  known,
  onChange,
}: {
  swim: string
  label: string
  value: string
  known: KnownTimes
  onChange: (value: string) => void
}) {
  const best = known.bests[swim]
  const last = known.lastSeason?.[swim]
  const fills = [
    { text: "Use PB", ms: best },
    // The same swim when their best is from last season.
    { text: "Use Last Season", ms: last === best ? undefined : last },
  ].filter(({ ms }) => ms && formatTime(ms) !== value)
  return (
    <>
      {fills.length > 0 ? (
        <span className="flex justify-end gap-2 max-sm:order-last max-sm:basis-full max-sm:pb-2">
          {fills.map(({ text, ms }) => (
            <button key={text} type="button" onClick={() => onChange(formatTime(ms!))} className={pbButtonClass}>
              {text} {formatTime(ms!)}
            </button>
          ))}
        </span>
      ) : null}
      <span className="w-24">
        <TimeInput ariaLabel={label} placeholder="Time" value={value} onChange={onChange} />
      </span>
    </>
  )
}

/** Beside an individual event that's picked: its time. */
export function EventTime({
  event,
  values,
  known,
  onChange,
}: {
  event: IntrasquadEventItem
  values: string[]
  known: KnownTimes
  onChange: (values: string[]) => void
}) {
  return (
    <EntryTime swim={event.event} label={`${event.event} time`} value={values[0]} known={known} onChange={(value) => onChange([value])} />
  )
}

/** Under a relay that's picked: what they'd go on each different leg. */
export function RelayTimes({
  event,
  values,
  known,
  onChange,
}: {
  event: IntrasquadEventItem
  values: string[]
  known: KnownTimes
  onChange: (values: string[]) => void
}) {
  const swims = entrySwims(event)
  return (
    <div className="flex flex-col gap-2 pb-3 pl-7">
      {swims.map((swim, i) => (
        <div key={swim} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="min-w-0 flex-1 text-sm text-foreground-secondary">{swim}</span>
          <EntryTime
            swim={swim}
            label={`${event.event} ${swim} time`}
            value={values[i]}
            known={known}
            onChange={(value) => onChange(values.map((v, x) => (x === i ? value : v)))}
          />
        </div>
      ))}
      {swims.length > 1 ? <p className="text-xs text-foreground-tertiary">A stroke left blank won&apos;t be swum.</p> : null}
    </div>
  )
}
