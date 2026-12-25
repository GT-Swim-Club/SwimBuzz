"use client"

import { useState } from "react"
import { ChoiceToggle, SelectField } from "@/components/ui/FormFields"
import { intrasquadEventChoices, intrasquadEventName, type IntrasquadEventItem } from "@swimbuzz/shared"
import { cardClass, ConfirmModal, EventBadge, IconAction, primaryButtonClass, secondaryButtonClass, type RunProps } from "./ui"
import { eventHappens } from "@swimbuzz/shared/intrasquad"

const GENDERS = [
  { value: "X", label: "Mixed" },
  { value: "WM", label: "Women & Men" },
  { value: "F", label: "Women" },
  { value: "M", label: "Men" },
] as const

export default function EventsTab({ state, run, pending }: RunProps) {
  const [event, setEvent] = useState("")
  const [gender, setGender] = useState<(typeof GENDERS)[number]["value"]>("X")
  const [removing, setRemoving] = useState<IntrasquadEventItem | null>(null)
  const locked = state.heatSheetFinal

  const choices = intrasquadEventChoices(state.course)
  const missing = choices.filter((name) => !state.events.some((e) => e.event === name))

  async function add(names: string[]) {
    const genders = gender === "WM" ? (["F", "M"] as const) : ([gender] as const)
    const events = names.flatMap((name) => genders.map((g) => ({ event: name, gender: g })))
    if (await run({ type: "addEvents", events })) setEvent("")
  }

  /** The events with a place in the order, which can be moved within it. */
  const ordered = state.events.filter((e) => e.number > 0).length

  function move(index: number, by: number) {
    const ids = state.events.map((e) => e.id)
    const [id] = ids.splice(index, 1)
    ids.splice(index + by, 0, id)
    void run({ type: "orderEvents", eventIds: ids })
  }

  const entered = (e: IntrasquadEventItem) => state.swimmers.filter((s) => s.entries.some((x) => x.eventId === e.id)).length

  return (
    <div className="flex flex-col gap-4">
      {locked ? null : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void add([event])
          }}
          className="grid grid-cols-2 gap-2 sm:flex sm:items-center"
        >
          <div className="sm:w-52">
            <SelectField
              ariaLabel="Event"
              placeholder="Event"
              value={event}
              onChange={setEvent}
              options={choices}
            />
          </div>
          <div className="sm:hidden">
            <SelectField ariaLabel="Gender" value={gender} onChange={(value) => setGender(value as typeof gender)} options={[...GENDERS]} />
          </div>
          <div className="flex-1 max-sm:hidden sm:max-w-md">
            <ChoiceToggle ariaLabel="Gender" value={gender} onChange={setGender} options={GENDERS} />
          </div>
          <button type="submit" disabled={!event || pending} className={`${primaryButtonClass} ${missing.length > 0 ? "" : "max-sm:col-span-2"}`}>
            Add
          </button>
          {missing.length > 0 ? (
            <button type="button" disabled={pending} onClick={() => add(missing)} className={secondaryButtonClass}>
              Add All
            </button>
          ) : null}
        </form>
      )}
      {state.events.length > 0 ? (
        <ol className={`${cardClass} gap-0 [column-rule:1px_solid_var(--brand-color-border)] ${state.events.length > 8 ? "lg:columns-2" : ""}`}>
          {state.events.map((e, i) => (
            <li key={e.id} className="-mb-px flex min-h-[3.0625rem] break-inside-avoid items-center gap-3 border-b border-border py-2 pl-4 pr-2">
              <EventBadge number={e.number} />
              <span className={`min-w-0 flex-1 truncate text-sm font-medium ${eventHappens(state, e) ? "text-foreground" : "text-foreground-tertiary"}`}>{intrasquadEventName(e)}</span>
              <span className="whitespace-nowrap pr-2 text-sm tabular-nums text-foreground-tertiary">
                {entered(e) > 0 ? `${entered(e)} ${entered(e) === 1 ? "entry" : "entries"}` : ""}
              </span>
              {locked ? null : (
                <span className="flex">
                  {e.number > 0 ? (
                    <>
                      <IconAction icon="arrowUp" label="Move Up" disabled={i === 0 || pending} onClick={() => move(i, -1)} />
                      <IconAction icon="arrowDown" label="Move Down" disabled={i === ordered - 1 || pending} onClick={() => move(i, 1)} />
                    </>
                  ) : null}
                  <IconAction
                    icon="x"
                    label="Remove"
                    disabled={pending}
                    onClick={() => (entered(e) > 0 ? setRemoving(e) : void run({ type: "removeEvent", eventId: e.id }))}
                  />
                </span>
              )}
            </li>
          ))}
        </ol>
      ) : null}
      {removing ? (
        <ConfirmModal
          title={`Remove ${intrasquadEventName(removing)} and its ${entered(removing)} ${entered(removing) === 1 ? "entry" : "entries"}?`}
          confirmLabel="Remove"
          danger
          pending={pending}
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            await run({ type: "removeEvent", eventId: removing.id })
            setRemoving(null)
          }}
        />
      ) : null}
    </div>
  )
}
