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
import type { QualifiersShare } from "./use-qualifiers-share"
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

type FilterProps = {
  gender: NationalsGender
  onGenderChange: (gender: NationalsGender) => void
  season: string
  seasons: string[]
  onSeasonChange: (season: string) => void
}

const genderLabelOf = (gender: NationalsGender) => GENDER_OPTIONS.find(([value]) => value === gender)?.[1] ?? "All"

function GenderOptions() {
  return GENDER_OPTIONS.map(([value, text]) => (
    <option key={value} value={value}>
      {text}
    </option>
  ))
}

function SeasonOptions({ seasons }: { seasons: string[] }) {
  return seasons.map((s) => (
    <option key={s} value={s}>
      {formatSeasonLabel(s)}
    </option>
  ))
}

/** The Nationals toolbar's Gender and Season dropdowns. Once it condenses (phones) they're in NationalsMenu instead. */
export default function NationalsFilters({ gender, onGenderChange, season, seasons, onSeasonChange }: FilterProps) {
  if (useToolbarCondensed()) return null
  return (
    <>
      <ToolbarSelect
        label="Gender"
        icon="roster"
        current={genderLabelOf(gender)}
        active={gender !== "all"}
        value={gender}
        onChange={(v) => onGenderChange(v as NationalsGender)}
      >
        <GenderOptions />
      </ToolbarSelect>
      <ToolbarSelect
        label="Season"
        icon="calendar"
        current={formatSeasonLabel(season)}
        active={false}
        value={season}
        onChange={onSeasonChange}
      >
        <SeasonOptions seasons={seasons} />
      </ToolbarSelect>
    </>
  )
}

function ProbeSelect({ value, children }: { value: string; children: ReactNode }) {
  return (
    <select tabIndex={-1} value={value} onChange={() => {}} className={probeSelectClass}>
      {children}
    </select>
  )
}

type Submenu = "gender" | "season" | "group" | "share"

/**
 * The Nationals toolbar's three-dot menu: Group by, then Share. Once the toolbar condenses
 * (phones) Gender and Season fold in too, so the row fits a 360px-wide phone; its width probe then
 * counts those two dropdowns beside the button, so FluidToolbar's fit check reads the same width
 * in both modes and can't flip-flop. Gold while a choice inside it is off its default.
 */
export function NationalsMenu({
  gender,
  onGenderChange,
  season,
  seasons,
  onSeasonChange,
  byEvent,
  onByEventChange,
  share,
}: FilterProps & {
  byEvent: boolean
  onByEventChange: (byEvent: boolean) => void
  /** Null when there's nothing to share (no standards). */
  share: QualifiersShare | null
}) {
  const condensed = useToolbarCondensed()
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

  const active = byEvent || (condensed && gender !== "all")

  return (
    <div className="relative shrink-0">
      {condensed ? (
        <div aria-hidden className="pointer-events-none invisible absolute left-0 top-0 h-0 w-0 overflow-hidden">
          <div data-measure className="flex w-max gap-3">
            <ProbeSelect value={gender}>
              <GenderOptions />
            </ProbeSelect>
            <ProbeSelect value={season}>
              <SeasonOptions seasons={seasons} />
            </ProbeSelect>
            <span className="w-[42px]" />
          </div>
        </div>
      ) : null}
      <button
        type="button"
        aria-label="More options"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o)
          setSubmenu(null)
          if (!open) share?.clearError()
        }}
        className={`${toolbarIconButtonClass} ${active ? "text-accent" : ""}`}
      >
        <LedgerIcon name="more" className="h-[18px] w-[18px] shrink-0" />
        {!open && <HoverDetail label={share?.busy ? "Exporting PDF…" : "More options"} />}
      </button>
      {menu.mounted ? (
        <>
          {open ? <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} /> : null}
          {/* Hangs off the button's right edge, slid back inside the window wherever the button sits. */}
          <div ref={panelRef} role="menu" className={`${menuPanel} ${menuMotion(menu.visible)}`}>
            {condensed ? (
              <>
                <MenuSubmenu icon="users" label="Gender" value={genderLabelOf(gender)} active={gender !== "all"} {...submenuProps("gender")}>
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
              </>
            ) : null}
            <MenuSubmenu icon="listOrdered" label="Group by" value={byEvent ? "By event" : "By athlete"} active={byEvent} {...submenuProps("group")}>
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
            {share ? (
              <MenuSubmenu icon="share" label="Share" {...submenuProps("share")}>
                <MenuItem
                  role="menuitem"
                  icon="fileList"
                  label={share.busy ? "Exporting PDF…" : "Download PDF"}
                  onClick={() => {
                    if (!share.busy) choose(() => void share.downloadPdf())
                  }}
                />
              </MenuSubmenu>
            ) : null}
          </div>
        </>
      ) : null}
      {share?.error && !open ? (
        <p className="absolute right-0 top-full mt-1 whitespace-nowrap text-xs text-error">{share.error}</p>
      ) : null}
    </div>
  )
}
