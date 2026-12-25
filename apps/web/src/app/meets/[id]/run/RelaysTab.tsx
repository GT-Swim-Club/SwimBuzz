"use client"

import { useEffect, useState } from "react"
import { FormError } from "@/components/ui/FormFields"
import SpinnerScreen from "@/components/ui/SpinnerScreen"
import { eventHappens } from "@/lib/intrasquad/view"
import { relayLegEvents } from "@/lib/intrasquad/relay-projection"
import type { RelayResult, StrokeTimes } from "@/lib/meet/relay-builder"
import { INTRASQUAD_RELAY_MIN, type IntrasquadEventItem, type IntrasquadState } from "@swimbuzz/shared"
import { RelayEditHint } from "../relays/RelayLegs"
import { fetchRelays, relayPool, unbuiltRelays } from "./build-relays"
import TeamRelays, { savedKey } from "./TeamRelays"
import { cardClass, Empty, EventTitle, primaryButtonClass, type RunProps } from "./ui"

const TEAMS = [1, 2] as const

/** Both teams' leg times by relay, kept so going between tabs doesn't load them again. */
const timesCache = new Map<string, Promise<RelayResult>>()

function useRelayTimes(state: IntrasquadState, event: IntrasquadEventItem) {
  const ids = TEAMS.flatMap((team) => relayPool(state, event, team).pool.map((s) => s.athleteId)).sort()
  const key = [state.meetId, event.id, ...ids].join()
  const [loaded, setLoaded] = useState<{ key: string; times: RelayResult; error: string | null } | null>(null)
  useEffect(() => {
    let current = true
    let request = timesCache.get(key)
    if (!request) {
      request = fetchRelays(state, event, ids, 1)
      timesCache.set(key, request)
    }
    request.then(
      (times) => current && setLoaded({ key, times, error: null }),
      (err) => {
        timesCache.delete(key)
        // Everyone reads NT, so relays can still be put together by hand.
        const times = { relay: event.event, course: state.course, teams: [], strokeTimes: {} }
        if (current) setLoaded({ key, times, error: err instanceof Error ? err.message : "Couldn't load times" })
      }
    )
    return () => {
      current = false
    }
    // The key covers the event and who can swim it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return loaded?.key === key ? loaded : null
}

/** Leg times that came with the page, so saved relays show at once while the dated ones load. */
function roughTimes(state: IntrasquadState, event: IntrasquadEventItem): RelayResult {
  const legEvents = relayLegEvents(event.event)
  const strokeTimes: StrokeTimes = Object.fromEntries(
    state.swimmers.map((s) => [
      s.athleteId,
      {
        name: s.name,
        gender: s.gender,
        times: Object.fromEntries(
          legEvents.flatMap((name) => {
            const timeMs = state.legTimes[s.athleteId]?.[name]
            return timeMs != null ? [[name.split(" ")[1].toLowerCase(), { timeMs, event: name }]] : []
          })
        ),
      },
    ])
  )
  return { relay: event.event, course: state.course, teams: [], strokeTimes }
}

export default function RelaysTab(props: RunProps) {
  const { state, pending, buildRelays, buildingRelays: building } = props
  const [error, setError] = useState<string | null>(null)
  const relays = state.events.filter((e) => e.isRelay && eventHappens(state, e))
  if (relays.length === 0) return <Empty>No relays with {INTRASQUAD_RELAY_MIN} sign-ups yet.</Empty>
  if (!state.swimmers.some((s) => s.team)) {
    return (
      <Empty
        action={
          <button type="button" onClick={() => props.goTo("teams")} className={primaryButtonClass}>
            Go to Teams
          </button>
        }
      >
        Make teams first.
      </Empty>
    )
  }

  const unbuilt = unbuiltRelays(state)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {unbuilt.length > 0 && !state.heatSheetFinal ? (
          <button type="button" disabled={building || pending} onClick={async () => setError(await buildRelays())} className={primaryButtonClass}>
            Build All
          </button>
        ) : null}
        <p className="text-xs text-foreground-secondary">
          <RelayEditHint />
        </p>
      </div>
      <FormError>{error}</FormError>
      {building ? <SpinnerScreen label="Building relays…" className="min-h-72 rounded-lg border border-border bg-background" /> : null}
      {/* Hidden, not removed: relays being edited keep their changes. */}
      <div className={building ? "hidden" : "flex flex-col gap-4"}>
        {relays.map((event) => (
          <RelayEvent key={event.id} {...props} event={event} />
        ))}
      </div>
    </div>
  )
}

/** One relay event: both teams' relays. */
function RelayEvent({ event, ...props }: RunProps & { event: IntrasquadEventItem }) {
  const { state } = props
  const loaded = useRelayTimes(state, event)
  return (
    // The swimmer list opens over the edge of the card.
    <section className={cardClass.replace("overflow-hidden ", "")}>
      <EventTitle event={event} />
      {loaded?.error ? (
        <div className="px-4 pb-3">
          <FormError>{loaded.error}</FormError>
        </div>
      ) : null}
      <div className="grid border-t border-border md:grid-cols-2 md:divide-x md:divide-border">
        {TEAMS.map((team) => (
          <TeamRelays
            // Saved relays replace what was being edited.
            key={`${team}-${savedKey(state, event, team)}-${loaded ? "" : "loading"}`}
            {...props}
            event={event}
            team={team}
            times={loaded?.times ?? roughTimes(state, event)}
            loading={!loaded}
          />
        ))}
      </div>
    </section>
  )
}
