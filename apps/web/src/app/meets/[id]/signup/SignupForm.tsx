"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"
import { FormError } from "@/components/ui/FormFields"
import { useUnsavedChangesGuard } from "@/lib/use-unsaved-changes-guard"
import { formatZonedInstant, intrasquadEntryName, type IntrasquadEntryInput, type IntrasquadSignup } from "@swimbuzz/shared"
import { readTyped, relayTimesLabel, toggleTyped, typedTimes, type TypedTimes } from "@swimbuzz/shared/intrasquad"
import { EventTime, RelayTimes } from "../run/EntryTimes"
import { cardClass, Checkbox, ConfirmModal, Empty, EventBadge, primaryButtonClass, secondaryButtonClass } from "../run/ui"

const toPicked = (signup: IntrasquadSignup): TypedTimes => typedTimes(signup.events, signup.entries)

export default function SignupForm({ meetId, meetHref, initial }: { meetId: string; meetHref: string; initial: IntrasquadSignup }) {
  const router = useRouter()
  const [signup, setSignup] = useState(initial)
  const [picked, setPicked] = useState(() => toPicked(initial))
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [withdrawing, setWithdrawing] = useState(false)
  const dirty = JSON.stringify(Object.entries(picked).sort()) !== JSON.stringify(Object.entries(toPicked(signup)).sort())
  const { navigate } = useUnsavedChangesGuard(dirty)

  const individual = signup.events.filter((e) => !e.isRelay)
  const relays = signup.events.filter((e) => e.isRelay)
  const count = Object.keys(picked).length
  const locked = new Set(signup.entries.filter((e) => e.locked).map((e) => e.eventId))
  const closes = signup.closesAt ? formatZonedInstant(signup.closesAt, signup.timeZone) : null

  if (!signup.open && signup.entries.length === 0) return <Empty>Sign-ups are closed.</Empty>

  async function save(entries: IntrasquadEntryInput[]) {
    setPending(true)
    setError(null)
    try {
      const res = await fetch(`/api/meets/${meetId}/intrasquad/signup`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries }),
      })
      const body = await res.json().catch(() => null)
      if (!res.ok || !body) throw new Error(body?.error ?? "Couldn't save. Try again.")
      setSignup(body)
      setPicked(toPicked(body))
      navigate(meetHref)
      router.refresh()
    } catch (err) {
      setError((err as Error).message)
      setPending(false)
    }
  }

  function submit() {
    const read = readTyped(signup.events, picked, true)
    if ("error" in read) return setError(read.error)
    const { entries } = read
    if (entries.length === 0) return setError("Choose at least one event")
    void save(entries)
  }

  const section = (label: string, events: typeof signup.events, max: number | null) => {
    const count = events.filter((e) => e.id in picked).length
    return events.length > 0 ? (
      <section className={cardClass}>
        <h2 className="flex items-baseline justify-between px-4 py-3 text-xs font-semibold uppercase tracking-[0.16em] text-accent">
          {label}
          {max != null ? (
            <span className="tracking-normal tabular-nums text-foreground-tertiary">
              {count} / {max}
            </span>
          ) : null}
        </h2>
        {events.map((event) => {
          const on = event.id in picked
          const editable = signup.open && !locked.has(event.id)
          const entered = signup.entries.find((e) => e.eventId === event.id)
          const setTimes = (values: string[]) => setPicked((prev) => ({ ...prev, [event.id]: values }))
          return (
            <div key={event.id} className="border-t border-border px-4">
              <div className="flex min-h-14 flex-wrap items-center gap-x-3">
                <label className="flex min-h-14 min-w-0 flex-1 cursor-pointer items-center gap-2.5 self-stretch text-sm font-medium text-foreground">
                  <Checkbox
                    checked={on}
                    disabled={!signup.open || (!on && max != null && count >= max)}
                    onChange={() => setPicked((prev) => toggleTyped(signup.events, prev, event))}
                  />
                  <EventBadge number={event.number} />
                  <span className="truncate">{intrasquadEntryName(event)}</span>
                </label>
                {!on ? null : !editable ? (
                  <span className="text-sm tabular-nums text-foreground-secondary">
                    {event.isRelay ? relayTimesLabel(event, entered?.legMs ?? []) : picked[event.id][0]}
                  </span>
                ) : event.isRelay ? null : (
                  <EventTime event={event} values={picked[event.id]} known={signup} onChange={setTimes} />
                )}
              </div>
              {on && editable && event.isRelay ? (
                <RelayTimes event={event} values={picked[event.id]} known={signup} onChange={setTimes} />
              ) : null}
            </div>
          )
        })}
      </section>
    ) : null
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
      className="flex flex-col gap-4"
    >
      {signup.open && closes ? (
        <p className="text-sm text-foreground-secondary">
          Closes {closes.date}, {closes.time}
        </p>
      ) : null}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {section("Events", individual, signup.maxEvents)}
        {section("Relays", relays, signup.maxRelays)}
      </div>
      {signup.open ? (
        // Always in reach, however long the list of events.
        <div className="sticky bottom-4 z-20 flex flex-wrap items-center justify-end gap-2 rounded-2xl border border-border bg-background/95 px-4 py-3 shadow-lg shadow-black/5 backdrop-blur">
          <div className="min-w-0 flex-1 text-sm text-foreground-secondary">
            {error ? <FormError>{error}</FormError> : `${count} ${count === 1 ? "event" : "events"}`}
          </div>
          {signup.entries.length > 0 ? (
            <button type="button" disabled={pending} onClick={() => setWithdrawing(true)} className={secondaryButtonClass}>
              Withdraw
            </button>
          ) : null}
          <button type="submit" disabled={pending || !dirty} className={primaryButtonClass}>
            {pending ? "Saving…" : signup.entries.length > 0 ? "Save" : "Sign Up"}
          </button>
        </div>
      ) : null}
      {withdrawing ? (
        <ConfirmModal
          title="Withdraw from this meet?"
          confirmLabel="Withdraw"
          danger
          pending={pending}
          onClose={() => setWithdrawing(false)}
          onConfirm={async () => {
            await save([])
            setWithdrawing(false)
          }}
        />
      ) : null}
    </form>
  )
}
