"use client"

import { useMemo, useState } from "react"
import { AppIcon } from "@/components/ui/AppIcon"
import SpinnerScreen from "@/components/ui/SpinnerScreen"
import { formatPoints } from "@swimbuzz/shared"
import {
  bandClass,
  cardClass,
  ConfirmModal,
  Empty,
  IconAction,
  primaryButtonClass,
  secondaryButtonClass,
  TeamPillToneFor,
  type RunProps,
} from "./ui"
import { balanceRelays, balanceSwimmers, projectedTotals, suggestChanges, teamName, teamsBalanced } from "@swimbuzz/shared/intrasquad"

export default function TeamsTab({ state, run, pending, buildingRelays, goTo }: RunProps) {
  const [balancing, setBalancing] = useState(false)
  const [clearing, setClearing] = useState(false)
  const swimmers = useMemo(() => balanceSwimmers(state), [state])
  const totals = useMemo(() => projectedTotals(state), [state])
  const unassigned = swimmers.filter((s) => s.team == null)
  const suggestions = useMemo(
    () => (unassigned.length === 0 && !state.events.some((e) => e.posted) ? suggestChanges(swimmers, balanceRelays(state)) : []),
    [state, swimmers, unassigned.length]
  )
  const balanced = useMemo(() => teamsBalanced(swimmers, balanceRelays(state)), [state, swimmers])
  const names = new Map(state.swimmers.map((s) => [s.athleteId, s.name]))
  const teamOf = new Map(swimmers.map((s) => [s.id, s.team]))

  if (swimmers.length === 0) {
    return (
      <Empty
        action={
          <button type="button" onClick={() => goTo("entries")} className={primaryButtonClass}>
            Go to Entries
          </button>
        }
      >
        No sign-ups yet.
      </Empty>
    )
  }

  /** What a change leaves: the points apart, and the women and men on each team when that changes. */
  function after(ids: string[], gap: number): string {
    const counts = ([["women", "F"], ["men", "M"]] as const).flatMap(([label, gender]) => {
      const count = (moved: boolean) =>
        ([1, 2] as const).map((team) => {
          const on = (s: (typeof swimmers)[number]) => (moved && ids.includes(s.id) ? (s.team === 1 ? 2 : 1) : s.team)
          return swimmers.filter((s) => s.gender === gender && on(s) === team).length
        })
      const [now, then] = [count(false), count(true)]
      return now[0] === then[0] ? [] : [`${then[0]}–${then[1]} ${label}`]
    })
    return [...counts, gap === 0 ? "Even points" : `${formatPoints(gap)} points apart`].join(" · ")
  }

  async function balance() {
    setBalancing(true)
    await run({ type: "balance" })
    setBalancing(false)
  }

  const row = (s: (typeof swimmers)[number]) => (
    <li key={s.id} className="flex items-center gap-2 border-t border-border py-1 pl-4 pr-2">
      <span className="min-w-0 flex-1 truncate text-sm text-foreground">{names.get(s.id)}</span>
      <span className="text-sm tabular-nums text-foreground-secondary">{formatPoints(s.points)}</span>
      {s.team ? (
        <>
          <IconAction
            icon="lock"
            label={s.locked ? "Unlock" : "Lock to Team"}
            active={s.locked}
            aria-pressed={s.locked}
            disabled={pending}
            onClick={() => run({ type: "lockTeam", athleteId: s.id, locked: !s.locked })}
          />
          <IconAction
            icon={s.team === 1 ? "arrowRight" : "arrowLeft"}
            label={`Move to ${teamName(state, s.team === 1 ? 2 : 1)}`}
            disabled={pending}
            onClick={() => run({ type: "setTeams", teams: [{ athleteId: s.id, team: s.team === 1 ? 2 : 1 }] })}
          />
        </>
      ) : (
        ([1, 2] as const).map((team) => (
          <button
            key={team}
            type="button"
            disabled={pending}
            aria-label={`Put on ${teamName(state, team)}`}
            onClick={() => run({ type: "setTeams", teams: [{ athleteId: s.id, team }] })}
            className="rounded-lg px-1.5 py-1.5 transition-colors hover:bg-background-hover"
          >
            <TeamPillToneFor settings={state.settings} team={team} className="" />
          </button>
        ))
      )}
    </li>
  )

  const assigned = swimmers.length - unassigned.length
  const busy = pending || balancing || buildingRelays

  return (
    <>
      <div className="flex flex-col gap-4">
        {state.heatSheetFinal ? null : (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={busy || balanced} onClick={balance} className={`${primaryButtonClass} h-[38px] whitespace-nowrap`}>
              <AppIcon name="play" className="h-4 w-4" />
              Balance Teams
            </button>
            {assigned > 0 ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setClearing(true)}
                className={`${secondaryButtonClass} h-[38px] whitespace-nowrap`}
              >
                <AppIcon name="rotateCcw" className="h-4 w-4" />
                Unassign
              </button>
            ) : null}
            <p className="text-xs text-foreground-secondary max-sm:basis-full sm:ml-auto">
              Balanced by gender, points, and entries per event
            </p>
          </div>
        )}

        {balancing ? (
          <SpinnerScreen label="Balancing teams…" className="min-h-72 rounded-xl border border-border bg-background" />
        ) : (
          <>
            {suggestions.length > 0 ? (
              <section className={cardClass}>
                <h2 className={bandClass}>Suggested Changes</h2>
                {suggestions.map((change) => (
                  <div key={change.ids.join()} className="flex items-center gap-3 border-t border-border py-2 pl-4 pr-2 text-sm">
                    <span className="flex min-w-0 flex-1 flex-col gap-x-3 sm:flex-row sm:items-center sm:justify-between">
                      <span className="text-foreground">
                        {change.ids.length === 2
                          ? change.ids.map((id) => names.get(id)).join(" ⇄ ")
                          : `${names.get(change.ids[0])} → ${teamName(state, teamOf.get(change.ids[0]) === 1 ? 2 : 1)}`}
                      </span>
                      <span className="tabular-nums text-foreground-secondary">{after(change.ids, change.gap)}</span>
                    </span>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() =>
                        run({ type: "setTeams", teams: change.ids.map((id) => ({ athleteId: id, team: teamOf.get(id) === 1 ? 2 : 1 })) })
                      }
                      className={secondaryButtonClass}
                    >
                      {change.ids.length === 2 ? "Swap" : "Move"}
                    </button>
                  </div>
                ))}
              </section>
            ) : null}

            {unassigned.length > 0 ? (
              <section className={cardClass}>
                <h2 className={bandClass}>
                  <span className="flex-1">Unassigned</span>
                  <span className="tabular-nums">{unassigned.length}</span>
                </h2>
                <ul className="md:grid md:grid-cols-2">{unassigned.map(row)}</ul>
              </section>
            ) : null}

            {assigned > 0 ? (
              // The gaps are the lines between the teams.
              <div className="grid gap-px overflow-hidden rounded-xl border border-border bg-border md:grid-cols-2">
                {([1, 2] as const).map((team) => {
                  const members = swimmers.filter((s) => s.team === team)
                  const groups = [
                    { label: "Women", rows: members.filter((s) => s.gender === "F"), points: totals.women[team - 1] },
                    { label: "Men", rows: members.filter((s) => s.gender === "M"), points: totals.men[team - 1] },
                  ]
                  return (
                    <section key={team} className="min-w-0 bg-background">
                      <header className="flex items-baseline gap-3 px-4 py-3">
                        <h2 className="min-w-0 flex-1 truncate text-lg font-semibold text-foreground">{teamName(state, team)}</h2>
                        <span className="text-sm tabular-nums text-foreground-secondary">
                          {members.length} {members.length === 1 ? "swimmer" : "swimmers"}
                        </span>
                        <span className="text-lg font-semibold tabular-nums text-accent">{formatPoints(totals.combined[team - 1])}</span>
                      </header>
                      {groups.map(({ label, rows, points }) =>
                        rows.length > 0 ? (
                          <div key={label}>
                            <h3 className={`${bandClass} border-t border-border`}>
                              <span className="flex-1">
                                {label} · {rows.length}
                              </span>
                              <span className="tabular-nums">{points > 0 ? formatPoints(points) : ""}</span>
                            </h3>
                            <ul>{[...rows].sort((a, b) => b.points - a.points).map(row)}</ul>
                          </div>
                        ) : null
                      )}
                      {totals.relays.some((points) => points > 0) ? (
                        <h3 className={`${bandClass} border-t border-border`}>
                          <span className="flex-1">Relays</span>
                          <span className="tabular-nums">{formatPoints(totals.relays[team - 1])}</span>
                        </h3>
                      ) : null}
                    </section>
                  )
                })}
              </div>
            ) : null}
          </>
        )}
      </div>
      {clearing ? (
        <ConfirmModal
          title={state.relays.length > 0 ? "Unassign everyone and remove their relays?" : "Unassign everyone?"}
          confirmLabel="Unassign"
          danger
          pending={pending}
          onClose={() => setClearing(false)}
          onConfirm={() => {
            setClearing(false)
            void run({ type: "clearTeams" })
          }}
        />
      ) : null}
    </>
  )
}
