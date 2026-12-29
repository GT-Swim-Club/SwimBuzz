"use client"

import { useState } from "react"
import { LedgerIcon } from "@/components/meet/Ledger"
import DropdownPanel from "@/components/ui/DropdownPanel"
import HoverDetail from "@/components/ui/HoverDetail"
import { toolbarIconButtonClass } from "@/components/ui/FluidToolbar"
import { MenuItem, MenuSubmenu, menuPanel } from "@/app/meets/[id]/MeetMenu"
import { useEscapeToClose } from "@/lib/use-escape-to-close"
import {
  CLEARANCE_OPTIONS,
  GENDER_OPTIONS,
  rosterFilterLabel as label,
  rosterFiltersActive,
  SWIMCLOUD_OPTIONS,
  type RosterFilters,
} from "@/lib/roster/roster-filters"
import type { RosterShare } from "./use-roster-share"

const SHARE_FORMATS = [
  ["pdf", "fileList", "Download PDF"],
  ["csv", "fileTable", "Download CSV"],
] as const

type Submenu = "gender" | "clearance" | "swimcloud" | "share"

/**
 * The roster toolbar's three-dot menu: staff's filters (gender, clearance and SwimCloud status), then
 * Share. Athletes only filter by gender, which has its own dropdown in the toolbar, so theirs is just
 * Share. The dots turn gold while a filter inside is on.
 */
export default function RosterMenu({
  filters,
  staff,
  onChange,
  share,
}: {
  filters: RosterFilters
  staff: boolean
  onChange: (key: keyof RosterFilters, value: string) => void
  share: RosterShare
}) {
  const [open, setOpen] = useState(false)
  const [submenu, setSubmenu] = useState<Submenu | null>(null)

  useEscapeToClose(open, () => setOpen(false))

  const submenuProps = (key: Submenu) => ({
    open: submenu === key,
    onOpenChange: (next: boolean) => setSubmenu((cur) => (next ? key : cur === key ? null : cur)),
  })

  function choose(key: keyof RosterFilters, value: string) {
    onChange(key, value)
    setOpen(false)
  }

  const active = staff && rosterFiltersActive(filters)

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        aria-label="More options"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o)
          setSubmenu(null)
          if (!open) share.clearError()
        }}
        className={`${toolbarIconButtonClass} ${active ? "text-accent" : ""}`}
      >
        <LedgerIcon name="more" className="h-[18px] w-[18px] shrink-0" />
        {!open && <HoverDetail label={share.busy ? `Exporting ${share.busy.toUpperCase()}…` : "More options"} />}
      </button>
      <DropdownPanel open={open} onBackdropClick={() => setOpen(false)} role="menu" className={menuPanel}>
        {staff && (
          <>
            <MenuSubmenu
              icon="users"
              label="Gender"
              value={label(GENDER_OPTIONS, filters.gender)}
              active={filters.gender !== "all"}
              {...submenuProps("gender")}
            >
              {GENDER_OPTIONS.map(([value, text]) => (
                <MenuItem
                  key={value}
                  icon="users"
                  label={text}
                  selected={filters.gender === value}
                  onClick={() => choose("gender", value)}
                />
              ))}
            </MenuSubmenu>
            <MenuSubmenu
              icon="clipboardCheck"
              label="Clearance"
              value={label(CLEARANCE_OPTIONS, filters.clearance)}
              active={filters.clearance !== "all"}
              {...submenuProps("clearance")}
            >
              {CLEARANCE_OPTIONS.map(([value, text]) => (
                <MenuItem
                  key={value}
                  icon="clipboardCheck"
                  label={text}
                  selected={filters.clearance === value}
                  onClick={() => choose("clearance", value)}
                />
              ))}
            </MenuSubmenu>
            <MenuSubmenu
              icon="swim"
              label="SwimCloud"
              value={label(SWIMCLOUD_OPTIONS, filters.swimcloud)}
              active={filters.swimcloud !== "all"}
              {...submenuProps("swimcloud")}
            >
              {SWIMCLOUD_OPTIONS.map(([value, text]) => (
                <MenuItem
                  key={value}
                  icon="swim"
                  label={text}
                  selected={filters.swimcloud === value}
                  onClick={() => choose("swimcloud", value)}
                />
              ))}
            </MenuSubmenu>
          </>
        )}
        <MenuSubmenu icon="share" label="Share" {...submenuProps("share")}>
          {SHARE_FORMATS.map(([format, icon, text]) => (
            <MenuItem
              key={format}
              role="menuitem"
              icon={icon}
              label={share.busy === format ? `Exporting ${format.toUpperCase()}…` : text}
              onClick={() => {
                if (share.busy) return
                setOpen(false)
                void share.download(format)
              }}
            />
          ))}
        </MenuSubmenu>
      </DropdownPanel>
      {share.error && !open ? (
        <p className="absolute right-0 top-full mt-1 whitespace-nowrap text-xs text-error">{share.error}</p>
      ) : null}
    </div>
  )
}
