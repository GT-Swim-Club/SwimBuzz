"use client"

import { useId, useMemo, useState } from "react"
import DropdownPanel from "@/components/ui/DropdownPanel"
import UnofficialMark from "@/components/ui/UnofficialMark"
import { formatLegTime, type AthleteOption, type Leg } from "@/lib/meet/relay-builder"
import { parseSwimTime } from "@/lib/swim/swim-parse"
import { formatSwimDate, formatTime } from "@/lib/utils"

/** What the relay builders (a meet's relays and an intrasquad's) share for showing and editing a leg. */

/** Swim date under a time (marked when it's a relay split); red when outside the preferred range. */
export function SourceDate({ leg }: { leg: Leg }) {
  if (leg.custom) {
    return <span className="mt-0.5 text-[11px] text-foreground-secondary">Custom time</span>
  }
  if (leg.signup) return <span className="mt-0.5 text-[11px] text-foreground-secondary">Sign-up time</span>
  if (!leg.sourceDate && !leg.relaySplit) return null
  return (
    <span
      className={
        "mt-0.5 text-[11px] " +
        (leg.outsideWindow ? "text-error" : "text-foreground-secondary")
      }
      title={leg.outsideWindow ? "Outside the preferred date range" : undefined}
    >
      {[leg.relaySplit && "Relay split", leg.unofficial && "Unofficial", leg.sourceDate && formatSwimDate(leg.sourceDate)]
        .filter(Boolean)
        .join(" · ")}
    </span>
  )
}

export function athleteName(athlete: AthleteOption): string {
  return athlete.name?.trim() || "Unknown"
}

export function GenderTag({ gender }: { gender?: "M" | "F" }) {
  if (!gender) return null
  return (
    <span className="rounded-full border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-accent">
      {gender}
    </span>
  )
}

export type LegCandidate = {
  athlete: AthleteOption
  timeMs: number | null
  /** The time is from an unofficial meet (intrasquad): shown "*22.31". */
  unofficial?: boolean
  /** Where they are now: "B · Leg 2", "Alternate", or null. */
  place: string | null
}

/** Inline roster autocomplete that replaces a relay leg's name while editing. */
export function LegNameEditor({
  initialName,
  candidates,
  onPick,
  onCancel,
}: {
  initialName: string
  candidates: LegCandidate[]
  onPick: (athlete: AthleteOption) => void
  onCancel: () => void
}) {
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const listId = useId()
  // The editor opens with its list, so focusing the field (on mount) opens it.
  const [open, setOpen] = useState(false)
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q
      ? candidates.filter((c) => athleteName(c.athlete).toLowerCase().includes(q))
      : candidates
  }, [candidates, query])
  const highlighted = Math.min(active, Math.max(0, matches.length - 1))

  return (
    <div className="relative w-56 max-w-full">
      <input
        autoFocus
        type="text"
        role="combobox"
        aria-expanded={matches.length > 0}
        aria-controls={listId}
        aria-activedescendant={matches[highlighted] ? `${listId}-${highlighted}` : undefined}
        aria-label="Swimmer"
        value={query}
        placeholder={initialName}
        onChange={(e) => {
          setQuery(e.target.value)
          setActive(0)
        }}
        onFocus={() => setOpen(true)}
        onBlur={onCancel}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault()
            setActive(Math.min(highlighted + 1, matches.length - 1))
          } else if (e.key === "ArrowUp") {
            e.preventDefault()
            setActive(Math.max(highlighted - 1, 0))
          } else if (e.key === "Enter") {
            e.preventDefault()
            if (matches[highlighted]) onPick(matches[highlighted].athlete)
          } else if (e.key === "Escape") {
            e.preventDefault()
            e.stopPropagation()
            onCancel()
          }
        }}
        className="w-full rounded-md border border-primary bg-background px-2 py-1 text-sm font-medium outline-none"
      />
      <DropdownPanel
        as="ul"
        open={open}
        align="left"
        edgePx={8}
        id={listId}
        role="listbox"
        // Keep focus in the input so blur doesn't cancel before a pick or scroll.
        onMouseDown={(e) => e.preventDefault()}
        className="z-20 max-h-64 w-72 max-w-[80vw] overflow-auto rounded-lg border border-border bg-background-elevated py-1 shadow-lg"
      >
        {matches.length === 0 ? (
          <li className="px-3 py-2 text-sm text-foreground-secondary">No matching athletes</li>
        ) : (
          matches.map((c, i) => (
            <li
              key={c.athlete.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === highlighted}
              onMouseEnter={() => setActive(i)}
              onClick={() => onPick(c.athlete)}
              className={
                "flex cursor-pointer items-center justify-between gap-3 px-3 py-1.5 text-sm " +
                (i === highlighted ? "bg-background-hover" : "")
              }
            >
              <span className="min-w-0">
                <span className="block truncate">{athleteName(c.athlete)}</span>
                {c.place ? (
                  <span className="block text-xs text-foreground-secondary">{c.place}</span>
                ) : null}
              </span>
              <span className="shrink-0 font-mono text-xs text-foreground-secondary">
                <UnofficialMark unofficial={c.unofficial} />
                {formatLegTime(c.timeMs)}
              </span>
            </li>
          ))
        )}
      </DropdownPanel>
    </div>
  )
}

/** Inline custom-time input for a relay leg. */
export function LegTimeEditor({
  timeMs,
  onSave,
  onCancel,
}: {
  timeMs: number | null
  onSave: (timeMs: number) => void
  onCancel: () => void
}) {
  const [value, setValue] = useState(timeMs == null ? "" : formatTime(timeMs))
  const [invalid, setInvalid] = useState(false)

  function parsed(): number | null {
    const ms = parseSwimTime(value)
    return ms != null && Number.isFinite(ms) && ms > 0 ? ms : null
  }

  function commit(fromBlur: boolean) {
    const ms = parsed()
    if (ms == null) {
      if (fromBlur || !value.trim()) onCancel()
      else setInvalid(true)
      return
    }
    if (ms === timeMs) onCancel()
    else onSave(ms)
  }

  return (
    <input
      autoFocus
      type="text"
      inputMode="decimal"
      aria-label="Custom time"
      aria-invalid={invalid}
      value={value}
      placeholder="24.31"
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => {
        setValue(e.target.value)
        setInvalid(false)
      }}
      onBlur={() => commit(true)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault()
          commit(false)
        } else if (e.key === "Escape") {
          e.preventDefault()
          e.stopPropagation()
          onCancel()
        }
      }}
      className={
        "w-20 rounded-md border bg-background px-2 py-0.5 text-right font-mono text-[13px] outline-none " +
        (invalid ? "border-error" : "border-primary")
      }
    />
  )
}

/**
 * How to edit the lineup. Touch screens tap rather than drag (dragging is unreliable there, and
 * picking a swimmer already in the lineup swaps them).
 */
export function RelayEditHint() {
  return (
    <>
      <span className="pointer-coarse:hidden">Drag to swap. Click a name or time to change it.</span>
      <span className="hidden pointer-coarse:inline">Tap a name to swap swimmers, or a time to change it.</span>
    </>
  )
}

/** An alternate's name, event and time, inside their row. */
export function AlternateLeg({ alt, medley, mixed }: { alt: Leg; medley: boolean; mixed: boolean }) {
  return (
    <>
      <div className="min-w-0">
        <p className="flex min-w-0 items-center gap-1.5 text-sm text-foreground-secondary">
          <span className="truncate">{alt.name}</span>
          {mixed ? <GenderTag gender={alt.gender} /> : null}
        </p>
        {!medley ? <p className="text-xs leading-4 text-foreground-secondary">{alt.event}</p> : null}
      </div>
      <div className="flex shrink-0 flex-col items-end leading-tight">
        <span className="font-mono text-sm tabular-nums text-foreground-secondary">
          <UnofficialMark unofficial={alt.unofficial && !alt.custom} />
          {formatLegTime(alt.timeMs)}
        </span>
        <SourceDate leg={alt} />
      </div>
    </>
  )
}

/** Where each swimmer's row is, before a swap moves it. */
export function captureRowPositions(rows: Map<string, HTMLElement>): Map<string, DOMRect> {
  return new Map([...rows].map(([athleteId, row]) => [athleteId, row.getBoundingClientRect()]))
}

/** Slide each row from where it was to where the swap put it. */
export function animateRowSwap(rows: Map<string, HTMLElement>, previousPositions: Map<string, DOMRect>) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
  window.requestAnimationFrame(() => {
    for (const [athleteId, previous] of previousPositions) {
      const row = rows.get(athleteId)
      if (!row) continue
      const offsetX = previous.left - row.getBoundingClientRect().left
      const offsetY = previous.top - row.getBoundingClientRect().top
      if (Math.abs(offsetX) < 1 && Math.abs(offsetY) < 1) continue
      row.getAnimations().forEach((animation) => animation.cancel())
      row.animate(
        [
          {
            transform: `translate(${offsetX}px, ${offsetY}px)`,
            backgroundColor: "color-mix(in srgb, var(--brand-color-primary) 18%, transparent)",
          },
          { transform: "translate(0, 0)", backgroundColor: "transparent" },
        ],
        { duration: 320, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
      )
    }
  })
}
