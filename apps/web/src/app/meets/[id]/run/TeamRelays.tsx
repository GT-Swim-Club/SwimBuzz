"use client"

import { useRef, useState, type ReactNode, type RefObject } from "react"
import { FormError } from "@/components/ui/FormFields"
import UnofficialMark from "@/components/ui/UnofficialMark"
import {
  ALTERNATES_SHOWN,
  alternateGroups,
  canDropOnSlot,
  formatLegTime,
  isMedleyRelay,
  lineupTeamsOf,
  locKey,
  medleyStrokeGroups,
  moveRelayRow,
  RELAY_LETTERS,
  replaceLeg,
  setLegTime,
  type LineupTeam,
  type RelayResult,
  type RowLoc,
} from "@/lib/meet/relay-builder"
import type { IntrasquadEventItem } from "@swimbuzz/shared"
import {
  AlternateLeg,
  animateRowSwap,
  captureRowPositions,
  GenderTag,
  LegNameEditor,
  LegTimeEditor,
  SourceDate,
} from "../relays/RelayLegs"
import { buildLineup } from "./build-relays"
import { IconAction, primaryButtonClass, secondaryButtonClass, TeamPillToneFor, type RunProps } from "./ui"
import {
  legCandidates,
  lineupChanged,
  lineupProblem,
  relayPool,
  savedLineup,
  savedRelays,
  teamName,
  timedLineup,
  toRelaySet,
} from "@swimbuzz/shared/intrasquad"

type Drag = {
  from: RowLoc | null
  target: string | null
  setFrom: (at: RowLoc | null) => void
  setTarget: (key: string | null) => void
}

/** A relay leg or alternate that can be dragged onto another to swap them. */
function DragRow({
  at,
  athleteId,
  rows,
  drag,
  draggable,
  canDrop,
  onDrop,
  className,
  children,
}: {
  at: RowLoc
  athleteId: string
  rows: RefObject<Map<string, HTMLElement>>
  drag: Drag
  draggable: boolean
  canDrop: (to: RowLoc) => boolean
  onDrop: (to: RowLoc) => void
  className: string
  children: ReactNode
}) {
  const key = locKey(at)
  const dragging = drag.from != null && locKey(drag.from) === key
  function end() {
    drag.setFrom(null)
    drag.setTarget(null)
  }
  return (
    <div
      ref={(element) => {
        if (element) rows.current.set(athleteId, element)
        else rows.current.delete(athleteId)
      }}
      draggable={draggable}
      onDragStart={(e) => {
        drag.setFrom(at)
        e.dataTransfer.effectAllowed = "move"
        e.dataTransfer.setData("text/plain", key)
      }}
      onDragOver={(e) => {
        if (!canDrop(at)) {
          e.dataTransfer.dropEffect = "none"
          drag.setTarget(null)
          return
        }
        e.preventDefault()
        e.dataTransfer.dropEffect = "move"
        drag.setTarget(key)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node) && drag.target === key) drag.setTarget(null)
      }}
      onDrop={(e) => {
        e.preventDefault()
        onDrop(at)
        end()
      }}
      onDragEnd={end}
      className={`flex items-center justify-between border-t border-border px-3 first:border-t-0 ${
        draggable ? "cursor-grab active:cursor-grabbing " : ""
      }${dragging ? "opacity-40 " : ""}${drag.target === key && !dragging ? "bg-primary/10 " : ""}${className}`}
    >
      {children}
    </div>
  )
}

/** One team's relays in one event, edited like a meet's relay builder. */
export default function TeamRelays({
  state,
  run,
  pending,
  event,
  team,
  times,
  loading,
}: RunProps & {
  event: IntrasquadEventItem
  team: 1 | 2
  times: RelayResult
  /** Shown with rough times while the real ones load: nothing can be changed yet. */
  loading: boolean
}) {
  const { pool, signedUp } = relayPool(state, event, team)
  const saved = savedRelays(state, event, team)
  const poolIds = new Set(pool.map((s) => s.athleteId))
  const signedUpIds = new Set(signedUp.map((s) => s.athleteId))
  const medley = isMedleyRelay(event.event)
  const mixed = event.gender === "X"
  const timed = (lineup: LineupTeam[]) => timedLineup(state, event, team, times, lineup)

  const [result, setResult] = useState<RelayResult>(() => timed(savedLineup(state, event, team)))
  const [editing, setEditing] = useState<{ key: string; field: "name" | "time" } | null>(null)
  const [dragFrom, setDragFrom] = useState<RowLoc | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const [showAlternates, setShowAlternates] = useState(false)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [building, setBuilding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const rows = useRef(new Map<string, HTMLElement>())

  const lineup = lineupTeamsOf(result)
  const dirty = !loading && lineupChanged(state, event, team, result)

  /** As many relays as sign-ups fill, or one from the whole team when too few signed up. */
  async function build() {
    setBuilding(true)
    setEditing(null)
    setError(null)
    try {
      const from = signedUp.length >= 4 ? signedUp : pool
      const count = Math.min(RELAY_LETTERS.length, Math.max(1, Math.floor(signedUp.length / 4)))
      const relays = toRelaySet(await buildLineup(state, event, from.map((s) => s.athleteId), count))
      await run({ type: "saveRelays", sets: [{ eventId: event.id, team, relays }] })
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't build relays")
    } finally {
      setBuilding(false)
    }
  }

  function removeRelay(letter: string) {
    setEditing(null)
    setResult(timed(lineup.filter((t) => t.letter !== letter).map((t, i) => ({ ...t, letter: RELAY_LETTERS[i] }))))
  }

  async function save() {
    const problem = lineupProblem(state, event, team, result)
    if (problem) return setError(problem)
    setError(null)
    await run({ type: "saveRelays", sets: [{ eventId: event.id, team, relays: toRelaySet(lineup) }] })
  }

  function swap(change: (current: RelayResult) => RelayResult) {
    const previous = captureRowPositions(rows.current)
    setEditing(null)
    setError(null)
    setResult(change)
    animateRowSwap(rows.current, previous)
  }

  const busy = building || pending || loading
  const drag = { from: dragFrom, target: dropTarget, setFrom: setDragFrom, setTarget: setDropTarget }
  const canDrop = (to: RowLoc) => dragFrom != null && canDropOnSlot(result, dragFrom, to, mixed)
  function drop(to: RowLoc) {
    if (dragFrom && canDrop(to)) swap((current) => moveRelayRow(current, dragFrom, to, mixed))
  }

  const shown = medley ? ALTERNATES_SHOWN.medley : ALTERNATES_SHOWN.free / 2
  const strokes = medley ? medleyStrokeGroups(result.relay) : []
  const groups = alternateGroups(result.alternates ?? [], medley, mixed, () => Infinity).map((group) => {
    const all = group.rows.filter(({ alt }) => signedUpIds.has(alt.athleteId))
    return {
      key: group.key,
      label: strokes.find((s) => s.stroke === group.key)?.label ?? "",
      count: all.length,
      rows: expanded[group.key] ? all : all.slice(0, shown),
    }
  })

  const hasAlternates = result.teams.length > 0 && groups.some((g) => g.count > 0)

  return (
    <div className="flex min-w-0 flex-col gap-3 p-4 max-md:border-t max-md:border-border max-md:first:border-t-0">
      <div className="flex min-h-9 flex-wrap items-center gap-2">
        <TeamPillToneFor settings={state.settings} team={team} className="" />
        <span className="text-sm text-foreground-tertiary">{signedUp.length} signed up</span>
        <span className="ml-auto flex gap-2">
          {state.heatSheetFinal ? null : (
            <button type="button" disabled={busy || pool.length < 4} onClick={build} className={secondaryButtonClass}>
              {building ? "Building…" : "Build"}
            </button>
          )}
          {dirty ? (
            <button type="button" disabled={busy} onClick={save} className={primaryButtonClass}>
              Save
            </button>
          ) : null}
        </span>
      </div>

      <div aria-busy={loading} className={`grid gap-3 transition-opacity ${loading ? "opacity-60" : ""}`}>
        {result.teams.map((relay) => (
          <div key={relay.letter} className="min-w-0 rounded-lg border border-border bg-background">
            <div className="flex items-center justify-between gap-2 border-b border-border py-1.5 pl-3 pr-1.5 text-[15px] font-medium text-foreground">
              <span className="truncate">
                {teamName(state, team)} {relay.letter}
              </span>
              <span className="flex min-h-8 shrink-0 items-center gap-1">
                <span className={`font-mono tabular-nums ${state.heatSheetFinal ? "pr-1.5" : ""}`}>{formatLegTime(loading ? saved.find((s) => s.letter === relay.letter)?.seedMs || null : relay.totalMs)}</span>
                {state.heatSheetFinal ? null : (
                  <IconAction icon="x" label="Remove Relay" disabled={busy} onClick={() => removeRelay(relay.letter)} />
                )}
              </span>
            </div>
            {relay.legs.map((leg, i) => {
              const at: RowLoc = { list: "team", letter: relay.letter, index: i }
              const key = locKey(at)
              const field = editing?.key === key ? editing.field : null
              const gone = !poolIds.has(leg.athleteId)
              return (
                <DragRow
                  key={leg.athleteId}
                  at={at}
                  athleteId={leg.athleteId}
                  rows={rows}
                  drag={drag}
                  draggable={!busy && field == null}
                  canDrop={canDrop}
                  onDrop={drop}
                  className="gap-2.5 py-1.5 last:rounded-b-lg"
                >
                  <div className="min-w-0">
                    <div className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-foreground">
                      {field === "name" ? (
                        <LegNameEditor
                          initialName={leg.name}
                          candidates={legCandidates(state, event, team, result, relay.letter, i)}
                          onPick={(athlete) =>
                            swap((current) =>
                              replaceLeg(current, relay.letter, i, { athleteId: athlete.id, name: athlete.name ?? "", gender: athlete.gender })
                            )
                          }
                          onCancel={() => setEditing(null)}
                        />
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          title="Change swimmer"
                          onClick={() => setEditing({ key, field: "name" })}
                          className={`-mx-1 min-w-0 cursor-text! truncate rounded px-1 text-left transition-colors hover:bg-background-hover ${gone ? "text-error" : ""}`}
                        >
                          {leg.name}
                        </button>
                      )}
                      {mixed ? <GenderTag gender={leg.gender} /> : null}
                    </div>
                    <p className="text-xs text-foreground-secondary">
                      {leg.event}
                      {gone ? <span className="text-error"> · Scratched</span> : null}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end text-right leading-tight">
                    {field === "time" ? (
                      <LegTimeEditor
                        timeMs={leg.timeMs}
                        onSave={(timeMs) => {
                          setEditing(null)
                          setError(null)
                          setResult((current) => setLegTime(current, relay.letter, i, timeMs))
                        }}
                        onCancel={() => setEditing(null)}
                      />
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        title="Enter a custom time"
                        onClick={() => setEditing({ key, field: "time" })}
                        className={`-mx-1 cursor-text! rounded px-1 font-mono text-[13px] tabular-nums transition-colors hover:bg-background-hover ${
                          leg.timeMs == null ? "text-error" : "text-foreground"
                        }`}
                      >
                        <UnofficialMark unofficial={leg.unofficial && !leg.custom} />
                        {formatLegTime(leg.timeMs)}
                      </button>
                    )}
                    <SourceDate leg={leg} />
                  </div>
                </DragRow>
              )
            })}
          </div>
        ))}
      </div>

      {hasAlternates ? (
        <button
          type="button"
          aria-expanded={showAlternates}
          onClick={() => setShowAlternates((show) => !show)}
          className="self-start text-sm font-medium text-foreground-secondary transition-colors hover:text-primary"
        >
          {showAlternates ? "Hide Alternates" : "Show Alternates"}
        </button>
      ) : null}
      <FormError>{error}</FormError>

      {hasAlternates && showAlternates ? (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] items-start gap-3">
          {groups.map((group) => (
            <div key={group.key} className="min-w-0 rounded-lg border border-border">
              {medley ? (
                <div className="flex items-baseline justify-between gap-2 border-b border-border px-3 py-2">
                  <span className="text-[13px] font-medium text-foreground">{group.label}</span>
                  <span className="text-xs text-foreground-secondary">{group.count}</span>
                </div>
              ) : null}
              {group.rows.map(({ alt, index }) => (
                <DragRow
                  key={`${alt.athleteId}-${index}`}
                  at={{ list: "alt", index }}
                  athleteId={alt.athleteId}
                  rows={rows}
                  drag={drag}
                  draggable={!busy}
                  canDrop={canDrop}
                  onDrop={drop}
                  className="gap-3 py-2"
                >
                  <AlternateLeg alt={alt} medley={medley} mixed={mixed} />
                </DragRow>
              ))}
              {group.count > shown ? (
                <button
                  type="button"
                  onClick={() => setExpanded((prev) => ({ ...prev, [group.key]: !prev[group.key] }))}
                  className="w-full rounded-b-lg border-t border-border px-3 py-2 text-left text-xs font-medium text-foreground-secondary transition-colors hover:bg-background-hover hover:text-foreground"
                >
                  {expanded[group.key] ? "Show less" : "Show more"}
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
