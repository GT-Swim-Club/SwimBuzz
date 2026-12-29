"use client"

import { useState } from "react"
import { FormError } from "@/components/ui/FormFields"
import SpinnerScreen from "@/components/ui/SpinnerScreen"
import { lineupTeamsOf, type RelayResult } from "@/lib/meet/relay-builder"
import { INTRASQUAD_RELAY_MIN, intrasquadEventName, type IntrasquadEventItem, type IntrasquadState } from "@swimbuzz/shared"
import { buildLineup } from "./build-relays"
import { useRelays } from "./use-relays"
import TeamRelays from "./TeamRelays"
import { cardClass, Empty, EventBadge, primaryButtonClass, secondaryButtonClass, type RunProps } from "./ui"
import {
  eventHappens,
  lineupChanged,
  lineupProblem,
  relayPool,
  relaysFor,
  relaysLocked,
  relaysOptimal,
  roughRelayTimes,
  savedLineup,
  savedRelaysKey,
  teamName,
  timedLineup,
  toRelaySet,
  unbuiltRelays,
  type RelayLineup,
} from "@swimbuzz/shared/intrasquad"

const TEAMS = [1, 2] as const

/** Both teams' leg times for a relay. */
function useRelayTimes(state: IntrasquadState, event: IntrasquadEventItem) {
  const ids = TEAMS.flatMap((team) => relayPool(state, event, team).pool.map((s) => s.athleteId))
  const loaded = useRelays(state, event, ids, 1)
  if (!loaded) return null
  // Without them everyone reads NT, so relays can still be put together by hand.
  const times: RelayResult = loaded.result ?? { relay: event.event, course: state.course, teams: [], strokeTimes: {} }
  return { times, error: loaded.error }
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
      {unbuilt.length > 0 && !state.heatSheetFinal ? (
        <button
          type="button"
          disabled={building || pending}
          onClick={async () => setError(await buildRelays())}
          className={`${primaryButtonClass} self-start`}
        >
          Build All
        </button>
      ) : null}
      <FormError>{error}</FormError>
      {building ? <SpinnerScreen label="Building relays…" className="min-h-72 rounded-xl border border-border bg-background" /> : null}
      {/* Hidden, not removed: relays being edited keep their changes. */}
      <div className={building ? "hidden" : "flex flex-col gap-8"}>
        {relays.map((event) => (
          <RelayEvent key={event.id} {...props} event={event} />
        ))}
      </div>
    </div>
  )
}

/** One team's relays in an event with any unsaved changes, and the fastest ones their sign-ups can make. */
function useTeamLineup(state: IntrasquadState, event: IntrasquadEventItem, team: 1 | 2, times: RelayResult, loading: boolean) {
  // Saved relays replace what was being edited.
  const key = `${team}-${savedRelaysKey(state, event, team)}-${loading}`
  const [edit, setEdit] = useState<{ key: string; result: RelayResult } | null>(null)
  const locked = relaysLocked(state, event, team)
  const result = edit?.key === key && !locked ? edit.result : timedLineup(state, event, team, times, savedLineup(state, event, team))

  const ids = relayPool(state, event, team).signedUp.map((s) => s.athleteId)
  /** As many relays as the sign-ups fill. */
  const relayCount = state.heatSheetFinal ? 0 : relaysFor(ids.length)
  const loaded = useRelays(state, event, ids, relayCount)
  const best = loaded?.result ? lineupTeamsOf(loaded.result) : null
  return {
    team,
    key,
    locked,
    result,
    change: (update: (current: RelayResult) => RelayResult) =>
      setEdit((prev) => ({ key, result: update(prev?.key === key ? prev.result : result) })),
    reset: () => setEdit(null),
    dirty: !loading && !locked && lineupChanged(state, event, team, result),
    relayCount,
    finding: relayCount > 0 && !loaded,
    optimal: relayCount === 0 || (best != null && relaysOptimal(result, best)),
    fastest: async () => best ?? (await buildLineup(state, event, ids, relayCount)),
  }
}

type TeamLineup = ReturnType<typeof useTeamLineup>

/** One relay event: both teams' relays. */
function RelayEvent({ event, ...props }: RunProps & { event: IntrasquadEventItem }) {
  const { state, run, pending } = props
  const loaded = useRelayTimes(state, event)
  const times = loaded?.times ?? roughRelayTimes(state, event)
  const one = useTeamLineup(state, event, 1, times, !loaded)
  const two = useTeamLineup(state, event, 2, times, !loaded)
  const teams = [one, two]
  const [optimizing, setOptimizing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const busy = optimizing || pending || !loaded

  async function saveTeam(team: TeamLineup, lineup: RelayLineup[]) {
    const saved = await run({ type: "saveRelays", sets: [{ eventId: event.id, team: team.team, relays: toRelaySet(lineup) }] })
    // Relays saved as they already were don't replace what was being edited.
    if (saved) team.reset()
  }

  async function optimize(team: TeamLineup) {
    setOptimizing(true)
    setError(null)
    try {
      await saveTeam(team, await team.fastest())
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't optimize relays")
    } finally {
      setOptimizing(false)
    }
  }

  async function save(team: TeamLineup) {
    const problem = lineupProblem(state, event, team.team, team.result)
    setError(problem)
    if (!problem) await saveTeam(team, lineupTeamsOf(team.result))
  }

  /** A team's buttons, on its own side of the event's name. */
  const actions = (team: TeamLineup, side: string) => (
    <div className={`flex min-w-0 flex-wrap gap-2 ${side}`}>
      {team.relayCount > 0 ? (
        <button
          type="button"
          disabled={busy || team.finding || team.optimal}
          onClick={() => optimize(team)}
          className={`${secondaryButtonClass} min-w-0 max-sm:px-2.5`}
        >
          <span className="truncate">Optimize {teamName(state, team.team)}</span>
        </button>
      ) : null}
      {team.dirty ? (
        <button type="button" disabled={busy} onClick={() => save(team)} className={`${primaryButtonClass} max-sm:px-2.5`}>
          Save
        </button>
      ) : null}
    </div>
  )

  return (
    <section className="flex flex-col gap-3">
      <div className={`${cardClass} grid min-h-12 grid-cols-[auto_auto] justify-between gap-x-2 px-4 py-2 sm:grid-cols-[1fr_auto_1fr] sm:items-center sm:gap-x-3`}>
        {actions(one, "")}
        <div className="flex min-w-0 items-center justify-center gap-2.5 max-sm:order-first max-sm:col-span-2 max-sm:min-h-8">
          <EventBadge number={event.number} />
          <h2 className="min-w-0 truncate text-sm font-semibold text-foreground">{intrasquadEventName(event)}</h2>
        </div>
        {actions(two, "flex-row-reverse")}
      </div>
      <FormError>{error ?? loaded?.error}</FormError>
      <div className="grid gap-4 md:grid-cols-2">
        {teams.map(({ team, key, locked, result, change }) => (
          <TeamRelays
            key={key}
            state={state}
            event={event}
            team={team}
            result={result}
            onChange={(update) => {
              setError(null)
              change(update)
            }}
            loading={!loaded}
            busy={busy}
            locked={locked}
          />
        ))}
      </div>
    </section>
  )
}
