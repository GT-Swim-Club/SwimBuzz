"use client"

import Link from "next/link"
import { useState } from "react"
import {
  MONTH_NAMES,
  WEEKDAY_NAMES,
  addUtcDays,
  buildWorkspaceHref,
  formatDayParam,
  startOfUtcWeek,
  type PracticeRailItem,
} from "./workspace-params"
import DropdownPanel from "@/components/ui/DropdownPanel"
import { practicePath } from "@/lib/slug"
import { getLocalDayKey } from "./PracticeCalendarLocal"

function startOfUtcMonth(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1))
}

function addUtcMonths(date: Date, months: number) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1))
}

type MonthPickerProps = {
  weekStart: Date
  practicesByDay: Record<string, PracticeRailItem[]>
  selectedDayKey?: string
  tags: string[]
  /** Called with the picked day's key — lets the rail jump to its week even when that practice is already open (the link alone is then a no-op navigation). */
  onPickDay: (dayKey: string) => void
  onClose: () => void
}

export default function MonthPickerPopover({ open, ...props }: MonthPickerProps & { open: boolean }) {
  return (
    <DropdownPanel
      open={open}
      align="left"
      edgePx={8}
      onBackdropClick={props.onClose}
      className="z-[41] w-64 rounded-2xl border border-border-secondary bg-background p-3 shadow-lg"
    >
      <MonthPicker {...props} />
    </DropdownPanel>
  )
}

/** Mounts each time the popover opens, so it starts on the selected day's (or the week's) month. */
function MonthPicker({
  weekStart,
  practicesByDay,
  selectedDayKey,
  tags,
  onPickDay,
  onClose,
}: MonthPickerProps) {
  const [viewedMonth, setViewedMonth] = useState(() => {
    if (selectedDayKey && /^\d{4}-\d{2}-\d{2}$/.test(selectedDayKey)) {
      const [year, month, day] = selectedDayKey.split("-").map(Number)
      return startOfUtcMonth(new Date(Date.UTC(year, month - 1, day)))
    }
    return startOfUtcMonth(weekStart)
  })
  const gridStart = startOfUtcWeek(viewedMonth)
  const cells = Array.from({ length: 42 }, (_, i) => {
    const date = addUtcDays(gridStart, i)
    return { date, inMonth: date.getUTCMonth() === viewedMonth.getUTCMonth() }
  })
  const todayKey = getLocalDayKey()

  return (
    <>
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <span className="whitespace-nowrap text-[15px] font-semibold text-foreground">
            {MONTH_NAMES[viewedMonth.getUTCMonth()]} {viewedMonth.getUTCFullYear()}
          </span>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setViewedMonth(addUtcMonths(viewedMonth, -1))}
              aria-label="Previous month"
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-foreground-secondary hover:bg-fill-secondary"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setViewedMonth(addUtcMonths(viewedMonth, 1))}
              aria-label="Next month"
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-foreground-secondary hover:bg-fill-secondary"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
          </div>
        </div>
        <div className="grid grid-cols-7 gap-0.5">
          {WEEKDAY_NAMES.map((d) => (
            <div key={d} className="py-[3px] text-center text-[10px] font-semibold text-foreground-tertiary">
              {d[0]}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-0.5">
          {cells.map(({ date, inMonth }) => {
            const key = formatDayParam(date)
            const dayPractices = practicesByDay[key] ?? []
            const isToday = key === todayKey
            const isSelected = key === selectedDayKey
            const hasPractice = dayPractices.length > 0
            const base = "flex aspect-square items-center justify-center rounded-full text-xs tabular-nums transition-colors"
            const textTone = isToday
              ? "text-accent font-semibold"
              : hasPractice && inMonth
                ? "text-foreground"
                : "text-foreground-tertiary"
            // Today wears the Today button's style (gold border on the soft gold wash).
            const bgTone = isToday ? "border border-primary bg-primary-bg" : isSelected ? "bg-primary/15" : ""
            const opacityTone = hasPractice ? "" : "opacity-40"

            if (!hasPractice) {
              return (
                <span
                  key={key}
                  className={`${base} ${textTone} ${bgTone} ${opacityTone} cursor-not-allowed`}
                >
                  {date.getUTCDate()}
                </span>
              )
            }

            const practice = dayPractices[0]
            return (
              <Link
                key={key}
                href={buildWorkspaceHref(practicePath(practice.slug ?? practice.id), { tags })}
                onClick={() => {
                  onPickDay(key)
                  onClose()
                }}
                className={`${base} ${textTone} ${bgTone} hover:bg-fill-secondary`}
              >
                {date.getUTCDate()}
              </Link>
            )
          })}
        </div>
    </>
  )
}
