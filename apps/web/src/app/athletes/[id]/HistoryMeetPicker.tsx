"use client"

import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react"
import { formatSeasonAge, formatSeasonLabel, seasonFromDate } from "@swimbuzz/shared"
import { AppIcon } from "@/components/ui/AppIcon"
import { useEscapeToClose } from "@/lib/use-escape-to-close"
import { useKeepInWindow } from "@/lib/use-keep-in-window"
import { formatDateRange } from "@/lib/utils"
import type { MeetGroup } from "@/lib/athlete/swim-history"
import { MeetListThumb } from "@/app/meets/MeetListMeta"

function MeetThumb({ iconUrl, size }: { iconUrl: string | null; size: number }) {
  // An empty slot keeps names lined up when a meet has no icon.
  return iconUrl ? (
    <MeetListThumb iconUrl={iconUrl} bannerUrl={null} size={size} />
  ) : (
    <span aria-hidden className="shrink-0" style={{ width: size, height: size }} />
  )
}

/**
 * The History header's meet picker: lists every meet (newest first, under season headings, with
 * its icon) and jumps to the page holding the one picked.
 */
export default function HistoryMeetPicker({
  groups,
  selected,
  onSelect,
  dob,
}: {
  groups: MeetGroup[]
  /** Birth date ("YYYY-MM-DD"): each season heading shows the athlete's age(s) that season. */
  dob: string | null
  /** Index into `groups` of the meet shown as current. */
  selected: number
  onSelect: (index: number) => void
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const panelRef = useKeepInWindow(open)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const current = groups[selected]

  const close = (refocus = false) => {
    setOpen(false)
    if (refocus) triggerRef.current?.focus()
  }
  useEscapeToClose(open, () => close(true))

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("pointerdown", onPointerDown)
    return () => document.removeEventListener("pointerdown", onPointerDown)
  }, [open])

  // On opening, the list starts on the current meet, which takes focus.
  useLayoutEffect(() => {
    const panel = panelRef.current
    if (!open || !panel) return
    const option = panel.querySelector<HTMLElement>('[aria-selected="true"]')
    if (option) {
      panel.scrollTop = option.offsetTop - panel.clientHeight / 2 + option.offsetHeight / 2
      option.focus({ preventScroll: true })
    }
  }, [open, panelRef])

  const pick = (index: number) => {
    onSelect(index)
    close(true)
  }

  const onListKeyDown = (e: React.KeyboardEvent) => {
    const options = [...(panelRef.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])]
    const at = options.indexOf(document.activeElement as HTMLElement)
    const go = (i: number) => {
      e.preventDefault()
      options[Math.max(0, Math.min(options.length - 1, i))]?.focus()
    }
    if (e.key === "ArrowDown") go(at + 1)
    else if (e.key === "ArrowUp") go(at - 1)
    else if (e.key === "Home") go(0)
    else if (e.key === "End") go(options.length - 1)
    else if (e.key === "Tab") close()
  }

  // Each meet's season, for a heading where the season changes.
  const seasons = groups.map((group) => seasonFromDate(group.start.slice(0, 10)))
  const seasonAge = (season: string) => formatSeasonAge(dob, season)

  return (
    <div ref={rootRef} className="relative min-w-0 max-w-64 flex-1">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={current ? `Jump to meet: ${current.meet}` : "Jump to meet"}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault()
            setOpen(true)
          }
        }}
        className={`flex h-[34px] w-full min-w-0 items-center gap-2 rounded-lg border bg-background pl-2.5 pr-2 text-left text-sm text-foreground transition-colors hover:bg-fill-secondary ${
          open ? "border-primary" : "border-border"
        }`}
      >
        {current?.iconUrl ? <MeetListThumb iconUrl={current.iconUrl} bannerUrl={null} size={22} /> : null}
        <span className="min-w-0 flex-1 truncate">{current?.meet}</span>
        <AppIcon
          name="chevronDown"
          className={`h-4 w-4 shrink-0 text-foreground-secondary transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open ? (
        <div
          ref={panelRef}
          role="listbox"
          aria-label="Meets"
          onKeyDown={onListKeyDown}
          className="absolute right-0 top-[calc(100%+6px)] z-[41] max-h-[min(60vh,420px)] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-border bg-background px-1.5 pb-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.12)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.4)]"
        >
          {groups.map((group, i) => {
            const season = seasons[i]
            const heading = i === 0 || season !== seasons[i - 1]
            const isSelected = i === selected
            return (
              <Fragment key={`${group.key}-${group.start}`}>
                {heading ? (
                  <div
                    role="presentation"
                    className="sticky top-0 z-[1] -mx-1.5 bg-background px-4 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-accent"
                  >
                    {formatSeasonLabel(season)}
                    {seasonAge(season) ? (
                      <span className="ml-1.5 font-medium normal-case tracking-normal text-foreground-tertiary">
                        ({seasonAge(season)})
                      </span>
                    ) : null}
                  </div>
                ) : null}
                <button
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => pick(i)}
                  className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-fill focus-visible:bg-fill ${
                    isSelected ? "text-accent" : "text-foreground"
                  }`}
                >
                  <MeetThumb iconUrl={group.iconUrl ?? null} size={28} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{group.meet}</span>
                    <span className="block text-xs text-foreground-tertiary">
                      {formatDateRange(group.start, group.end)}
                    </span>
                  </span>
                  {isSelected ? <AppIcon name="check" className="h-4 w-4 shrink-0" /> : null}
                </button>
              </Fragment>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}
