"use client"

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { AppIcon } from "@/components/ui/AppIcon"
import { FormError } from "@/components/ui/FormFields"
import { formatTime } from "@/lib/utils"
import { formatPoints, intrasquadEventName, parseTypedTime, punctuateTypedTime, typeTimeKey } from "@swimbuzz/shared"
import {
  canTime,
  laneSwims,
  splitIntervals,
  swimKey,
  TimerRejected,
  TimingSession,
  watchLabel,
  type IntrasquadTiming,
  type TimerEvent,
  type TimerSave,
  type TimerSwim,
  type WatchEntry,
} from "@swimbuzz/shared/intrasquad"
import { TIME_PAD_SPACE, TimePad, useTouch } from "./TimePad"
import { cardClass, ConfirmModal, Empty, EventBadge, primaryButtonClass, secondaryButtonClass, TeamPillToneFor } from "../run/ui"

const POLL_MS = 6000

function openSession(meetId: string, userId: string, initial: IntrasquadTiming) {
  const url = `/api/meets/${meetId}/intrasquad/timing`
  const key = `swimbuzz.timerSaves:${meetId}:${userId}`
  return new TimingSession(initial, {
    save: async (save: TimerSave) => {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(save) })
      const body = await res.json().catch(() => null)
      if (res.ok && body) return body as IntrasquadTiming
      // Signed out or a server hiccup: keep the time and try again.
      if (res.status >= 400 && res.status < 500 && res.status !== 401) throw new TimerRejected(body?.error ?? "Couldn't save")
      throw new Error("Not saved")
    },
    poll: async (version) => {
      const res = await fetch(`${url}?version=${version}`)
      return res.ok ? ((await res.json()) as IntrasquadTiming | null) : null
    },
    store: {
      read: async () => JSON.parse(window.localStorage.getItem(key) ?? "[]") as TimerSave[],
      write: async (saves) => window.localStorage.setItem(key, JSON.stringify(saves)),
    },
  })
}

/** For a timer: pick a lane, then type each heat's time as it finishes. */
export default function LaneTimer({ meetId, userId, initial }: { meetId: string; userId: string; initial: IntrasquadTiming }) {
  const [session] = useState(() => openSession(meetId, userId, initial))
  const { timing, unsaved, offline, error } = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot)
  const laneKey = `swimbuzz.timerLane:${meetId}`
  // Read once mounted: the server doesn't know this device's lane.
  const [lane, setLane] = useState<number | null>(null)
  /** An earlier (or later) swim opened from the list; otherwise the next one to time. */
  const [picked, setPicked] = useState<string | null>(null)

  useEffect(() => {
    try {
      const saved = Number(window.localStorage.getItem(laneKey) ?? NaN)
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (initial.lanes.includes(saved)) setLane(saved)
    } catch {}
  }, [laneKey, initial.lanes])

  useEffect(() => {
    const poll = () => {
      if (document.visibilityState === "visible") void session.poll()
    }
    const timer = setInterval(poll, POLL_MS)
    window.addEventListener("online", poll)
    document.addEventListener("visibilitychange", poll)
    return () => {
      clearInterval(timer)
      window.removeEventListener("online", poll)
      document.removeEventListener("visibilitychange", poll)
      session.dispose()
    }
  }, [session])

  const touch = useTouch()
  const [padOpen, setPadOpen] = useState(true)
  // Like a keyboard: gone when the page is tapped, back with the next time box.
  useEffect(() => {
    if (!touch) return
    const onDown = (e: PointerEvent) => {
      if (!(e.target as Element).closest("[data-time-pad], [data-time-form], [role=dialog], button, a")) setPadOpen(false)
    }
    document.addEventListener("pointerdown", onDown)
    return () => document.removeEventListener("pointerdown", onDown)
  }, [touch])

  function chooseLane(next: number) {
    setLane(next)
    setPadOpen(true)
    setPicked(null)
    try {
      window.localStorage.setItem(laneKey, String(next))
    } catch {}
  }

  const settings = { teamOne: timing.teams[0], teamTwo: timing.teams[1] }
  const events = new Map(timing.events.map((e) => [e.id, e]))
  const { swims, next, posted } = lane == null ? { swims: [], next: null, posted: new Set<string>() } : laneSwims(timing, lane)
  const pad = touch && padOpen
  const current = swims.find((s) => swimKey(s) === picked) ?? next

  return (
    <div className={`flex flex-col gap-4 ${pad && current ? TIME_PAD_SPACE : ""}`}>
      <div className="flex items-center gap-5">
        {([1, 2] as const).map((team) => (
          <span key={team} className="flex items-center gap-2 text-lg font-semibold tabular-nums text-foreground">
            <TeamPillToneFor settings={settings} team={team} className="" />
            {formatPoints(timing.score[team - 1])}
          </span>
        ))}
      </div>

      <div role="group" aria-label="Lane" className="flex items-center gap-2">
        <span className="text-sm font-medium text-foreground-secondary">Lane</span>
        <div className="flex flex-1 flex-wrap gap-1.5">
          {timing.lanes.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={n === lane}
              onClick={() => chooseLane(n)}
              className={`h-10 min-w-10 rounded-lg border px-2 text-base font-semibold tabular-nums transition-colors ${
                n === lane ? "border-primary bg-primary-bg text-accent" : "border-border text-foreground-secondary hover:bg-background-hover"
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      </div>

      {offline ? <p className="text-sm text-warning-text">No connection. Your times are kept and will save when it&apos;s back.</p> : null}
      <FormError>{error}</FormError>

      {lane == null ? (
        <Empty>Choose your lane.</Empty>
      ) : (
        <>
          {current ? (
            <SwimForm
              key={swimKey(current)}
              swim={current}
              event={events.get(current.eventId)!}
              settings={settings}
              touch={touch}
              pad={pad}
              onPad={setPadOpen}
              onSave={(entry) => {
                session.save({ eventId: current.eventId, heat: current.heat, lane: current.lane, entry })
                setPicked(null)
              }}
              onCancel={picked && next && swimKey(next) !== picked ? () => setPicked(null) : null}
            />
          ) : (
            <Empty>{swims.length > 0 ? `Lane ${lane} is done.` : `Nobody's in lane ${lane}.`}</Empty>
          )}
          {swims.length > 0 ? (
            <ol className={cardClass}>
              {swims.map((swim) => {
                const event = events.get(swim.eventId)!
                const key = swimKey(swim)
                const on = current != null && key === swimKey(current)
                return (
                  <li key={key} className="border-t border-border first:border-t-0">
                    <button
                      type="button"
                      aria-current={on ? "step" : undefined}
                      disabled={!canTime(swim, posted.has(swim.eventId))}
                      onClick={() => {
                        setPicked(key)
                        setPadOpen(true)
                      }}
                      className={`flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left text-sm transition-colors ${
                        on ? "bg-primary-bg" : "enabled:hover:bg-background-hover"
                      }`}
                    >
                      <EventBadge number={event.number} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-foreground">{swim.name}</span>
                        <span className="block truncate text-xs text-foreground-secondary">
                          {intrasquadEventName(event)} · Heat {swim.heat}
                        </span>
                      </span>
                      {unsaved.has(key) ? <span className="text-xs text-warning-text">Saving…</span> : null}
                      {swim.mine ? (
                        <span className="font-semibold tabular-nums text-foreground">{watchLabel(swim.mine)}</span>
                      ) : null}
                      {posted.has(swim.eventId) ? <AppIcon name="check" aria-label="Posted" className="h-4 w-4 shrink-0 text-success-text" /> : null}
                    </button>
                  </li>
                )
              })}
            </ol>
          ) : null}
        </>
      )}
    </div>
  )
}

function SwimForm({
  swim,
  event,
  settings,
  touch,
  pad,
  onPad,
  onSave,
  onCancel,
}: {
  swim: TimerSwim
  event: TimerEvent
  settings: { teamOne: string; teamTwo: string }
  /** Typing on the page's own number pad instead of a keyboard, and whether it's showing. */
  touch: boolean
  pad: boolean
  onPad: (open: boolean) => void
  onSave: (entry: WatchEntry | null) => void
  onCancel: (() => void) | null
}) {
  const { mine } = swim
  const [time, setTime] = useState(mine?.ms != null ? formatTime(mine.ms) : "")
  const [splits, setSplits] = useState(() => event.splits.map((_, i) => (mine?.splitMs[i] != null ? formatTime(mine.splitMs[i]) : "")))
  const [error, setError] = useState<string | null>(null)
  /** Asking before a no-show or a disqualification is saved. */
  const [confirming, setConfirming] = useState<"NS" | "DQ" | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const form = useRef<HTMLFormElement>(null)
  /** The box being typed in: a split's place, or null for the time. */
  const [box, setBox] = useState<number | null>(null)

  // Keep the buttons above the pad.
  useEffect(() => {
    const top = document.querySelector("[data-time-pad]")?.getBoundingClientRect().top
    const bottom = form.current?.getBoundingClientRect().bottom
    if (pad && top != null && bottom != null && bottom > top - 8) window.scrollBy({ top: bottom - top + 8, behavior: "smooth" })
  }, [pad])

  function pressKey(key: string) {
    setError(null)
    if (box == null) setTime((before) => typeTimeKey(before, key))
    else setSplits((prev) => prev.map((s, x) => (x === box ? typeTimeKey(s, key) : s)))
  }
  function clear() {
    onSave(null)
    // The same swim can still be the one to time, so the boxes empty with it.
    setTime("")
    setSplits(event.splits.map(() => ""))
    setError(null)
    // Ready to type again, with the pad open even if the box was already focused.
    input.current?.focus()
    setBox(null)
    onPad(true)
  }
  const focused = (place: number | null) => () => {
    setBox(place)
    onPad(true)
  }
  const ms = parseTypedTime(time)

  function save() {
    if (ms == null) {
      input.current?.focus()
      return setError("Enter the time")
    }
    const splitMs = splits.filter((s) => s.trim()).map(parseTypedTime)
    if (splitMs.length > 0 && (splitMs.includes(null) || !splitIntervals(splitMs as number[], ms, event.splits.length))) {
      return setError("Check the splits, or leave them all empty")
    }
    onSave({ ms, splitMs: splitMs as number[] })
  }

  const boxClass =
    "rounded-lg border border-border bg-background text-right font-mono tabular-nums text-foreground outline-none transition-[border-color,box-shadow] placeholder:text-foreground-quaternary"
  return (
    <form
      ref={form}
      data-time-form
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
      className="overflow-hidden rounded-xl border border-primary bg-background"
    >
      <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
        <EventBadge number={event.number} />
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{intrasquadEventName(event)}</h2>
        <span className="text-sm tabular-nums text-foreground-secondary">
          Heat {swim.heat} of {swim.heats}
        </span>
      </div>
      <div className="flex flex-col gap-4 p-4">
        <div>
          <p className="flex items-center text-2xl font-semibold text-foreground">
            <span className="truncate">{swim.name}</span>
            {event.isRelay ? null : <TeamPillToneFor settings={settings} team={swim.team} />}
          </p>
          {swim.legs.length > 0 ? <p className="mt-1 text-sm text-foreground-secondary">{swim.legs.join(", ")}</p> : null}
        </div>
        {event.splits.length > 0 ? (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {event.splits.map((mark, i) => (
              <input
                key={mark}
                type="text"
                onFocus={focused(i)}
                inputMode={touch ? "none" : "decimal"}
                autoComplete="off"
                aria-label={`Split at ${mark}`}
                placeholder={String(mark)}
                value={splits[i]}
                onChange={(e) => {
                  const { value } = e.target
                  setSplits((prev) => prev.map((s, x) => (x === i ? punctuateTypedTime(value, s) : s)))
                }}
                className={`${boxClass} h-11 min-w-0 px-2 text-base`}
              />
            ))}
          </div>
        ) : null}
        <div>
          <input
            ref={input}
            onFocus={focused(null)}
            type="text"
            inputMode={touch ? "none" : "decimal"}
            autoComplete="off"
            autoFocus
            enterKeyHint="done"
            aria-label="Time"
            placeholder="Time"
            value={time}
            onChange={(e) => {
              const { value } = e.target
              setTime((before) => punctuateTypedTime(value, before))
              setError(null)
            }}
            className={`${boxClass} h-16 w-full px-4 text-3xl font-semibold`}
          />
        </div>
        <FormError>{error}</FormError>
        <div className="flex gap-2">
          {onCancel ? (
            <button type="button" onClick={onCancel} className={`${secondaryButtonClass} h-12 flex-1 whitespace-nowrap !px-2`}>
              Cancel
            </button>
          ) : null}
          {mine ? (
            event.posted ? null : (
              <button type="button" onClick={clear} className={`${secondaryButtonClass} h-12 flex-1 whitespace-nowrap !px-2`}>
                Clear
              </button>
            )
          ) : (
            <button type="button" onClick={() => setConfirming("NS")} className={`${secondaryButtonClass} h-12 flex-1 whitespace-nowrap !px-2`}>
              No Show
            </button>
          )}
          {mine?.dq ? null : (
            <button type="button" onClick={() => setConfirming("DQ")} className={`${secondaryButtonClass} h-12 flex-1 whitespace-nowrap !px-2`}>
              DQ
            </button>
          )}
          <button type="submit" className={`${primaryButtonClass} h-12 flex-1 text-base`}>
            Save
          </button>
        </div>
      </div>
      {pad && !confirming ? (
        <TimePad
          onKey={pressKey}
          onDone={() => {
            // Out of the box too, so tapping it again brings the pad back.
            if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
            onPad(false)
          }}
        />
      ) : null}
      {confirming ? (
        <ConfirmModal
          title={confirming === "NS" ? `${swim.name} didn't swim?` : `Disqualify ${swim.name}?`}
          confirmLabel={confirming === "NS" ? "No Show" : "Disqualify"}
          pending={false}
          onClose={() => setConfirming(null)}
          onConfirm={() => {
            // A time already typed is kept with a disqualification.
            onSave(confirming === "NS" ? { ms: null, splitMs: [] } : { ms, splitMs: [], dq: true })
            setConfirming(null)
          }}
        />
      ) : null}
    </form>
  )
}
