"use client"

import { useRef, useState, type ReactNode, type RefObject } from "react"
import {
  ALTERNATES_SHOWN,
  alternateGroups,
  canDropOnSlot,
  formatLegTime,
  isMedleyRelay,
  locKey,
  medleyStrokeGroups,
  moveRelayRow,
  replaceLeg,
  setLegTime,
  type Leg,
  type RelayResult,
  type RowLoc,
} from "@/lib/meet/relay-builder"
import type { IntrasquadEventItem, IntrasquadState } from "@swimbuzz/shared"
import {
  AlternateLeg,
  animateRowSwap,
  captureRowPositions,
  GenderTag,
  LegNameEditor,
  LegTimeEditor,
  SourceDate,
} from "../relays/RelayLegs"
import { cardClass } from "./ui"
import {
  legCandidates,
  relayPool,
  savedRelays,
  teamName,
} from "@swimbuzz/shared/intrasquad"

type Drag = {
  from: RowLoc | null
  target: string | null
  setFrom: (at: RowLoc | null) => void
  setTarget: (key: string | null) => void
}

/** An intrasquad's own pages don't point out which times came from an unofficial meet. */
const unmarked = (leg: Leg): Leg => ({ ...leg, unofficial: false })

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
  event,
  team,
  result,
  onChange,
  loading,
  busy,
  locked,
}: {
  state: IntrasquadState
  event: IntrasquadEventItem
  team: 1 | 2
  result: RelayResult
  onChange: (update: (current: RelayResult) => RelayResult) => void
  /** Shown with rough times while the real ones load. */
  loading: boolean
  /** Nothing can be changed yet. */
  busy: boolean
  /** Set, only to look at (see relaysLocked). */
  locked: boolean
}) {
  const { pool, signedUp } = relayPool(state, event, team)
  const saved = savedRelays(state, event, team)
  const poolIds = new Set(pool.map((s) => s.athleteId))
  const signedUpIds = new Set(signedUp.map((s) => s.athleteId))
  const medley = isMedleyRelay(event.event)
  const mixed = event.gender === "X"

  const [editing, setEditing] = useState<{ key: string; field: "name" | "time" } | null>(null)
  const [dragFrom, setDragFrom] = useState<RowLoc | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const [showAlternates, setShowAlternates] = useState(false)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const rows = useRef(new Map<string, HTMLElement>())

  function swap(change: (current: RelayResult) => RelayResult) {
    const previous = captureRowPositions(rows.current)
    setEditing(null)
    onChange(change)
    animateRowSwap(rows.current, previous)
  }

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

  const hasAlternates = !locked && result.teams.length > 0 && groups.some((g) => g.count > 0)

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {result.teams.length === 0 ? (
        <div className={`${cardClass} flex items-center justify-between gap-2 px-3 py-2.5 text-[15px] font-medium text-foreground`}>
          <span className="truncate">{teamName(state, team)}</span>
          <span className="shrink-0 text-sm font-normal text-foreground-tertiary">{signedUp.length} signed up</span>
        </div>
      ) : null}

      <div aria-busy={loading} className={`grid gap-3 transition-opacity ${loading ? "opacity-60" : ""}`}>
        {result.teams.map((relay) => (
          <div key={relay.letter} className="min-w-0 rounded-xl border border-border bg-background">
            <div className="flex items-center justify-between gap-2 border-b border-border py-1.5 pl-3 pr-1.5 text-[15px] font-medium text-foreground">
              <span className="truncate">
                {teamName(state, team)} {relay.letter}
              </span>
              <span className="flex min-h-8 shrink-0 items-center pr-1.5 font-mono tabular-nums">
                {formatLegTime(loading ? saved.find((s) => s.letter === relay.letter)?.seedMs || null : relay.totalMs)}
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
                  draggable={!busy && !locked && field == null}
                  canDrop={canDrop}
                  onDrop={drop}
                  className="gap-2.5 py-1.5 last:rounded-b-xl"
                >
                  <div className="min-w-0">
                    <div className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-foreground">
                      {locked ? (
                        <span className={`min-w-0 truncate ${gone ? "text-error" : ""}`}>{leg.name}</span>
                      ) : field === "name" ? (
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
                    {locked ? (
                      <span className={`font-mono text-[13px] tabular-nums ${leg.timeMs == null ? "text-error" : "text-foreground"}`}>
                        {formatLegTime(leg.timeMs)}
                      </span>
                    ) : field === "time" ? (
                      <LegTimeEditor
                        timeMs={leg.timeMs}
                        onSave={(timeMs) => {
                          setEditing(null)
                          onChange((current) => setLegTime(current, relay.letter, i, timeMs))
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
                        {formatLegTime(leg.timeMs)}
                      </button>
                    )}
                    <SourceDate leg={unmarked(leg)} />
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

      {hasAlternates && showAlternates ? (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] items-start gap-3">
          {groups.map((group) => (
            <div key={group.key} className="min-w-0 rounded-xl border border-border bg-background">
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
                  <AlternateLeg alt={unmarked(alt)} medley={medley} mixed={mixed} />
                </DragRow>
              ))}
              {group.count > shown ? (
                <button
                  type="button"
                  onClick={() => setExpanded((prev) => ({ ...prev, [group.key]: !prev[group.key] }))}
                  className="w-full rounded-b-xl border-t border-border px-3 py-2 text-left text-xs font-medium text-foreground-secondary transition-colors hover:bg-background-hover hover:text-foreground"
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
