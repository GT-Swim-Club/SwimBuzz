"use client"

import { useState, type ReactNode } from "react"
import { formatSeasonLabel } from "@swimbuzz/shared"
import { LedgerIcon } from "@/components/meet/Ledger"
import HoverDetail from "@/components/ui/HoverDetail"
import ToolbarSelect from "@/components/ui/ToolbarSelect"
import { toolbarIconButtonClass, useToolbarCondensed } from "@/components/ui/FluidToolbar"
import { MenuItem, MenuSubmenu, menuMotion, menuPanel, useMenuPresence } from "@/app/meets/[id]/MeetMenu"
import { useEscapeToClose } from "@/lib/use-escape-to-close"
import { useKeepInWindow } from "@/lib/use-keep-in-window"
import type { QualifierGenderFilter as NationalsGender } from "@/lib/qualifiers/qualifier-events"

const GENDER_OPTIONS: [NationalsGender, string][] = [
  ["all", "All"],
  ["F", "Women"],
  ["M", "Men"],
]
const GROUP_OPTIONS: ["athlete" | "event", string][] = [
  ["athlete", "By athlete"],
  ["event", "By event"],
]

// Matches ToolbarSelect's full select, for the width probe below.
const probeSelectClass = "h-[42px] appearance-none rounded-lg border border-border pl-3 pr-9 text-sm tabular-nums"

/**
 * The Nationals toolbar's Gender, Season and Group by. With room they're three dropdowns; once the
 * toolbar condenses (phones) they fold into one Filters menu, so the row fits a 360px-wide phone.
 * One toolbar item either way, whose width probe is all three dropdowns side by side — so
 * FluidToolbar's fit check reads the same width in both modes and can't flip-flop.
 */
export default function NationalsFilters({
  gender,
  onGenderChange,
  season,
  seasons,
  onSeasonChange,
  byEvent,
  onByEventChange,
}: {
  gender: NationalsGender
  onGenderChange: (gender: NationalsGender) => void
  season: string
  seasons: string[]
  onSeasonChange: (season: string) => void
  byEvent: boolean
  onByEventChange: (byEvent: boolean) => void
}) {
  const condensed = useToolbarCondensed()
  const genderLabel = GENDER_OPTIONS.find(([value]) => value === gender)?.[1] ?? "All"
  const groupLabel = byEvent ? "By event" : "By athlete"

  const genderOptions = GENDER_OPTIONS.map(([value, text]) => (
    <option key={value} value={value}>
      {text}
    </option>
  ))
  const seasonOptions = seasons.map((s) => (
    <option key={s} value={s}>
      {formatSeasonLabel(s)}
    </option>
  ))
  const groupOptions = GROUP_OPTIONS.map(([value, text]) => (
    <option key={value} value={value}>
      {text}
    </option>
  ))

  return (
    <div className="relative inline-flex shrink-0 items-center gap-3">
      <div aria-hidden className="pointer-events-none invisible absolute left-0 top-0 h-0 w-0 overflow-hidden">
        <div data-measure className="flex w-max gap-3">
          <ProbeSelect value={gender}>{genderOptions}</ProbeSelect>
          <ProbeSelect value={season}>{seasonOptions}</ProbeSelect>
          <ProbeSelect value={byEvent ? "event" : "athlete"}>{groupOptions}</ProbeSelect>
        </div>
      </div>
      {condensed ? (
        <FiltersMenu
          gender={gender}
          genderLabel={genderLabel}
          onGenderChange={onGenderChange}
          season={season}
          seasons={seasons}
          onSeasonChange={onSeasonChange}
          byEvent={byEvent}
          groupLabel={groupLabel}
          onByEventChange={onByEventChange}
        />
      ) : (
        <>
          <ToolbarSelect
            label="Gender"
            icon="roster"
            current={genderLabel}
            active={gender !== "all"}
            value={gender}
            onChange={(v) => onGenderChange(v as NationalsGender)}
          >
            {genderOptions}
          </ToolbarSelect>
          <ToolbarSelect
            label="Season"
            icon="calendar"
            current={formatSeasonLabel(season)}
            active={false}
            value={season}
            onChange={onSeasonChange}
          >
            {seasonOptions}
          </ToolbarSelect>
          <ToolbarSelect
            label="Group by"
            icon="eventOrder"
            current={groupLabel}
            active={byEvent}
            value={byEvent ? "event" : "athlete"}
            onChange={(v) => onByEventChange(v === "event")}
          >
            {groupOptions}
          </ToolbarSelect>
        </>
      )}
    </div>
  )
}

function ProbeSelect({ value, children }: { value: string; children: ReactNode }) {
  return (
    <select tabIndex={-1} value={value} onChange={() => {}} className={probeSelectClass}>
      {children}
    </select>
  )
}

type Submenu = "gender" | "season" | "group"

/** The condensed toolbar's Filters menu (three dots), gold while gender or grouping is narrowed. */
function FiltersMenu({
  gender,
  genderLabel,
  onGenderChange,
  season,
  seasons,
  onSeasonChange,
  byEvent,
  groupLabel,
  onByEventChange,
}: {
  gender: NationalsGender
  genderLabel: string
  onGenderChange: (gender: NationalsGender) => void
  season: string
  seasons: string[]
  onSeasonChange: (season: string) => void
  byEvent: boolean
  groupLabel: string
  onByEventChange: (byEvent: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  const [submenu, setSubmenu] = useState<Submenu | null>(null)
  const menu = useMenuPresence(open)

  useEscapeToClose(open, () => setOpen(false))
  const panelRef = useKeepInWindow(open)

  const submenuProps = (key: Submenu) => ({
    open: submenu === key,
    onOpenChange: (next: boolean) => setSubmenu((cur) => (next ? key : cur === key ? null : cur)),
  })

  function choose(apply: () => void) {
    apply()
    setOpen(false)
  }

  const active = gender !== "all" || byEvent

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        aria-label="Filters"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o)
          setSubmenu(null)
        }}
        className={`${toolbarIconButtonClass} ${active ? "text-accent" : ""}`}
      >
        <LedgerIcon name="more" className="h-[18px] w-[18px] shrink-0" />
        {!open && <HoverDetail label="Filters" />}
      </button>
      {menu.mounted ? (
        <>
          {open ? <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} /> : null}
          {/* Hangs off the button's right edge, slid back inside the window wherever the button sits. */}
          <div ref={panelRef} role="menu" className={`${menuPanel} ${menuMotion(menu.visible)}`}>
            <MenuSubmenu icon="users" label="Gender" value={genderLabel} active={gender !== "all"} {...submenuProps("gender")}>
              {GENDER_OPTIONS.map(([value, text]) => (
                <MenuItem
                  key={value}
                  icon="users"
                  label={text}
                  selected={gender === value}
                  onClick={() => choose(() => onGenderChange(value))}
                />
              ))}
            </MenuSubmenu>
            <MenuSubmenu
              icon="calendar"
              label="Season"
              value={formatSeasonLabel(season)}
              active={false}
              {...submenuProps("season")}
            >
              {seasons.map((s) => (
                <MenuItem
                  key={s}
                  icon="calendar"
                  label={formatSeasonLabel(s)}
                  selected={season === s}
                  onClick={() => choose(() => onSeasonChange(s))}
                />
              ))}
            </MenuSubmenu>
            <MenuSubmenu icon="listOrdered" label="Group by" value={groupLabel} active={byEvent} {...submenuProps("group")}>
              {GROUP_OPTIONS.map(([value, text]) => (
                <MenuItem
                  key={value}
                  icon="listOrdered"
                  label={text}
                  selected={byEvent === (value === "event")}
                  onClick={() => choose(() => onByEventChange(value === "event"))}
                />
              ))}
            </MenuSubmenu>
          </div>
        </>
      ) : null}
    </div>
  )
}
