"use client"

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { formatDateRange, formatSwimDate, formatTime } from "@/lib/utils"
import { getPageScrollArea } from "@/lib/page-scroll"
import UnofficialMark from "@/components/ui/UnofficialMark"
import {
  compareSwimsNewestFirst,
  groupSwimsByMeet,
  isDeletableSwim,
  paginateMeetGroups,
  RELAY_SPLIT_LABEL,
  swimMeetHref,
  swimRoundLabel,
  type AthleteSwim,
  type SwimMarks,
} from "@/lib/athlete/swim-history"
import { MeetListThumb } from "@/app/meets/MeetListMeta"
import DeleteSwimButton from "./DeleteSwimButton"
import HistoryMeetPicker from "./HistoryMeetPicker"
import { DeltaPill, PbBadge } from "./SwimMarks"

const COLS_COACH =
  "grid-cols-[minmax(0,1fr)_152px_44px_112px_28px] max-[600px]:grid-cols-[minmax(0,1fr)_140px_36px_28px]"
const COLS_ATHLETE =
  "grid-cols-[minmax(0,1fr)_152px_44px_112px] max-[600px]:grid-cols-[minmax(0,1fr)_140px_36px]"

const DEFAULT_BUDGET_PX = 640
const MIN_BUDGET_PX = 360

/**
 * Vertical room the history card has before the bottom of the page's first screen,
 * so a page of meets fits without scrolling.
 */
function useHistoryBudget() {
  const cardRef = useRef<HTMLDivElement>(null)
  const [budget, setBudget] = useState(DEFAULT_BUDGET_PX)

  useEffect(() => {
    const scrollEl = document.getElementById("page-scroll")
    if (!scrollEl) return
    let phone = { width: 0, height: 0 }
    const measure = () => {
      const el = cardRef.current
      const area = getPageScrollArea()
      if (!el || !area) return
      let height = area.height
      if (area.documentScrolls) {
        // Safari's toolbar condensing makes the window taller mid-scroll; keep the shorter height
        // so the page of meets doesn't change length under the reader.
        const width = window.innerWidth
        height = phone.width === width ? Math.min(phone.height, height) : height
        phone = { width, height }
      }
      const top = el.getBoundingClientRect().top - area.top + area.scroller.scrollTop
      const belowTop = height - top - 24
      // Stacked under the sidebar the card starts past the first screen: fit a screenful instead.
      const room = belowTop >= MIN_BUDGET_PX ? belowTop : height - 80
      const next = Math.max(MIN_BUDGET_PX, Math.round(room))
      setBudget((prev) => (Math.abs(next - prev) > 8 ? next : prev))
    }
    const ro = new ResizeObserver(measure)
    ro.observe(scrollEl)
    if (scrollEl.firstElementChild) ro.observe(scrollEl.firstElementChild)
    measure()
    return () => ro.disconnect()
  }, [])

  return { cardRef, budget }
}

export default function SwimHistory({
  swims,
  marks,
  isCoach,
  dob,
  onOpenEvent,
  page,
  onPageChange,
  actions,
}: {
  swims: AthleteSwim[]
  marks: SwimMarks
  isCoach: boolean
  /** Birth date ("YYYY-MM-DD"), for the meet picker's ages by season. */
  dob: string | null
  /** `splits` opens the event's relay-split view. */
  onOpenEvent: (event: string, course: string, splits?: boolean) => void
  /** 1-based; kept by the parent so returning from an event drill-down keeps the page. */
  page: number
  onPageChange: (page: number) => void
  /** Icon buttons beside the pager (import, log a swim, …). */
  actions?: ReactNode
}) {
  const { cardRef, budget } = useHistoryBudget()

  const groups = useMemo(() => groupSwimsByMeet([...swims].sort(compareSwimsNewestFirst)), [swims])
  const pages = useMemo(() => paginateMeetGroups(groups, budget), [groups, budget])
  const totalPages = Math.max(1, pages.length)
  const current = Math.min(Math.max(1, page), totalPages)
  const [first, last] = pages[current - 1] ?? [0, -1]
  const visible = groups.slice(first, last + 1)
  // The meet picked in the dropdown while its page shows; otherwise the page's first meet.
  const [chosen, setChosen] = useState<number | null>(null)
  const selected = chosen != null && chosen >= first && chosen <= last ? chosen : first
  const jumpToMeet = (index: number) => {
    setChosen(index)
    const target = pages.findIndex(([from, to]) => index >= from && index <= to)
    if (target >= 0) onPageChange(target + 1)
  }
  // The delete column only earns its space when a swim on this page can be deleted.
  const showDelete = isCoach && visible.some((group) => group.swims.some(isDeletableSwim))
  const cols = showDelete ? COLS_COACH : COLS_ATHLETE

  return (
    <section className="flex flex-col gap-1.5">
      <div className="flex min-h-[34px] items-center justify-between gap-3">
        <h2 className="shrink-0 text-sm font-semibold uppercase tracking-[0.16em] text-accent">History</h2>
        <div className="flex min-w-0 flex-1 items-center justify-end gap-3">
          {totalPages > 1 && (
            // Jumps to the page holding the picked meet, in place of paging through them.
            <HistoryMeetPicker groups={groups} selected={selected} onSelect={jumpToMeet} dob={dob} />
          )}
          {actions}
        </div>
      </div>

      {swims.length === 0 ? (
        <div className="rounded-xl border border-border-secondary bg-background px-4 py-9 text-center shadow-xs">
          <p className="text-sm text-foreground-tertiary">No swims logged yet.</p>
        </div>
      ) : (
        <div ref={cardRef} className="overflow-hidden rounded-xl border border-border-secondary bg-background">
          {visible.map((group, gi) => (
            <div key={`${group.key}-${group.start}`} className={gi > 0 ? "border-t border-border-secondary" : ""}>
              <div
                className={`relative flex items-center gap-3 px-4 pb-2.5 pt-3.5 ${
                  group.href ? "transition-colors hover:bg-background-hover" : ""
                }`}
              >
                {group.iconUrl && <MeetListThumb iconUrl={group.iconUrl} bannerUrl={null} />}
                <div className="min-w-0">
                  <p className="truncate text-base font-semibold leading-[22px] text-foreground">
                    {group.href ? (
                      // Stretched over the whole header, dates included.
                      <Link href={group.href} className="after:absolute after:inset-0">
                        {group.meet}
                      </Link>
                    ) : (
                      group.meet
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-foreground-tertiary">
                    {formatDateRange(group.start, group.end)}
                  </p>
                </div>
              </div>
              {group.swims.map((swim) => {
                const href = swimMeetHref(swim)
                const round = swim.relaySplit ? RELAY_SPLIT_LABEL : swimRoundLabel(swim.tags)
                const isCurrentPb = marks.currentPb.has(swim.id)
                const wasPb = marks.pbAtTime.has(swim.id)
                const time = formatTime(swim.timeMs)
                return (
                  <div
                    key={swim.id}
                    className={`group relative grid ${cols} items-center gap-3 border-t border-border-secondary px-4 py-3 text-[15px] leading-[22px] max-[600px]:gap-2 ${
                      href ? "transition-colors hover:bg-background-hover" : ""
                    }`}
                  >
                    {/* The event name never gives up room: the round label is cut first. */}
                    <span className="flex min-w-0 items-baseline gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenEvent(swim.event, swim.course, Boolean(swim.relaySplit))}
                        className="relative z-[1] shrink-0 whitespace-nowrap text-left font-semibold text-foreground transition-colors hover:text-primary"
                      >
                        {swim.event}
                      </button>
                      <span className="shrink-0 text-foreground-secondary">{swim.course}</span>
                      {round && <span className="min-w-0 truncate text-foreground-secondary">{round}</span>}
                    </span>
                    <span className="flex items-center justify-end gap-2.5 font-mono font-medium tabular-nums text-foreground">
                      <DeltaPill delta={marks.improvement.get(swim.id) ?? null} />
                      <span className="w-20 shrink-0 text-right">
                        <UnofficialMark unofficial={swim.unofficial} />
                        {href ? (
                          // Stretched over the whole row; the event name, badges and delete sit above it.
                          <Link
                            href={href}
                            className="after:absolute after:inset-0"
                          >
                            {time}
                          </Link>
                        ) : (
                          time
                        )}
                      </span>
                    </span>
                    <span className="flex justify-center">
                      {(isCurrentPb || wasPb) && <PbBadge current={isCurrentPb} />}
                    </span>
                    <span className="whitespace-nowrap text-left text-sm text-foreground-secondary max-[600px]:hidden">
                      {formatSwimDate(swim.date)}
                    </span>
                    {showDelete && (
                      <span className="flex justify-end">
                        {isDeletableSwim(swim) && (
                          <DeleteSwimButton
                            swimId={swim.id}
                            event={swim.event}
                            course={swim.course}
                            timeLabel={time}
                            dateLabel={formatSwimDate(swim.date)}
                            meet={swim.meet || null}
                          />
                        )}
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
