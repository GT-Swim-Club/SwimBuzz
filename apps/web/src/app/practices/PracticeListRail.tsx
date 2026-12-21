"use client"

import { softGoldPillClass } from "@/components/ui/pill-styles"
import { useMemo } from "react"
import { formatPracticeDistance, formatZonedInstantRange } from "@swimbuzz/shared"
import { MONTH_SHORT_NAMES, buildWorkspaceHref, type PracticeRailItem } from "./workspace-params"
import { practicePath } from "@/lib/slug"
import { showCardTags, type PracticeCardLabel, type PracticeListSort } from "./usePracticePrefs"
import { SelectableRailCard, cardSelection, type RailSelection } from "./PracticeSelection"
import PrivateBadge from "./PrivateBadge"

export function sortPractices<T extends PracticeRailItem>(practices: T[], sort: PracticeListSort): T[] {
  const sorted = [...practices]
  switch (sort) {
    case "date-asc":
      sorted.sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      break
    case "yards-desc":
      sorted.sort((a, b) => b.totalDistance - a.totalDistance)
      break
    case "yards-asc":
      sorted.sort((a, b) => a.totalDistance - b.totalDistance)
      break
    case "date-desc":
    default:
      sorted.sort((a, b) => b.startsAt.localeCompare(a.startsAt))
      break
  }
  return sorted
}

function dayParts(dayKey: string) {
  const [y, m, d] = dayKey.split("-").map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return {
    dateNumber: date.getUTCDate(),
    month: MONTH_SHORT_NAMES[date.getUTCMonth()],
  }
}

export default function PracticeListRail({
  practices,
  selectedSlug,
  sort,
  tags,
  cardLabel,
  emptyMessage,
  selection,
}: {
  practices: PracticeRailItem[]
  selectedSlug?: string
  sort: PracticeListSort
  tags: string[]
  cardLabel: PracticeCardLabel
  emptyMessage: string
  selection: RailSelection
}) {
  const sorted = useMemo(() => sortPractices(practices, sort), [practices, sort])

  if (sorted.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center rounded-xl border border-border-secondary bg-background px-3 py-8 text-center text-[13px] text-foreground-secondary">
        {emptyMessage}
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto rounded-xl border border-border-secondary bg-background p-2">
      {sorted.map((practice) => {
        const selected = Boolean(selectedSlug) && (practice.slug ?? practice.id) === selectedSlug
        const { dateNumber, month } = dayParts(practice.dayKey)
        const showTags = showCardTags(tags, practice.tags, cardLabel)
        return (
          <SelectableRailCard
            key={practice.id}
            href={buildWorkspaceHref(practicePath(practice.slug ?? practice.id), { tags })}
            className="flex items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors"
            active={selected}
            selection={cardSelection(selection, practice.id)}
            trailing={
              <>
                {practice.isPrivate ? (
                  <PrivateBadge compact />
                ) : (
                  !practice.published && (
                    <span className={`rounded-full ${softGoldPillClass} px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide`}>
                      Draft
                    </span>
                  )
                )}
                {practice.totalDistance > 0 && (
                  <span className="text-xs tabular-nums text-foreground-tertiary">
                    {formatPracticeDistance(practice.totalDistance, practice.course)}
                  </span>
                )}
              </>
            }
          >
            <div className="w-10 shrink-0 text-center">
              <div className="text-[11px] font-medium uppercase tracking-wide text-foreground-tertiary">
                {month}
              </div>
              <div className="text-base font-semibold tabular-nums text-foreground">{dateNumber}</div>
            </div>
            <div className="min-w-0 flex-1">
              <p className="min-w-0 truncate text-sm font-medium leading-tight text-foreground">{practice.title}</p>
              <div className="mt-0.5 flex h-[18px] items-center">
                <p className="min-w-0 truncate text-xs text-foreground-tertiary">
                  {showTags
                    ? practice.tags.join(", ")
                    : formatZonedInstantRange(practice.startsAt, practice.endsAt, practice.timeZone).time}
                </p>
              </div>
            </div>
          </SelectableRailCard>
        )
      })}
    </div>
  )
}
