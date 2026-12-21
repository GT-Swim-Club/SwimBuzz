"use client"

import { softGoldPillClass } from "@/components/ui/pill-styles"
import Link from "next/link"
import { useEffect, useState } from "react"
import { createApiClient } from "@swimbuzz/api"
import {
  formatRecordTime,
  RECORD_HISTORY_CURRENT,
  recordDateLabel,
  recordSwimmerLabel,
  topTimesEventTitle,
  type RecordGender,
  type TeamAllRecordHistoryResponse,
  type TeamRecordHistoryEvent,
  type TeamRecordItem,
} from "@swimbuzz/shared"
import ManualRecordMark from "@/components/ui/ManualRecordMark"
import { Skeleton } from "@/components/ui/Skeleton"
import { recordHref } from "./RecordCells"

const api = createApiClient({})

/** Two cards to a row, like the Top 10 (grid rows stretch, so paired cards match in height). */
const GRID = "grid gap-3 lg:grid-cols-2"
/** Relays, with all four swimmers on a line beside the meet, get the full width: one card a row. */
const RELAY_GRID = "grid gap-3"

/** The DOM id of an event's history card, which the records view scrolls to. */
export function recordHistoryCardId(gender: RecordGender, event: string): string {
  return `history-${gender}-${event.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`
}

/** The swimmers' labels; a relay with no names known is one "–". */
function swimmerLabels(record: TeamRecordItem): string[] {
  const labels = record.swimmers.map((swimmer) => recordSwimmerLabel(record, swimmer))
  return labels.length === 0 || labels.every((label) => label === "–") ? ["–"] : labels
}

/** The gold pill on an event's current record. */
function CurrentPill() {
  return (
    <span className={`shrink-0 rounded-full ${softGoldPillClass} px-1.5 text-[11px] font-semibold leading-4`}>
      {RECORD_HISTORY_CURRENT}
    </span>
  )
}

/**
 * One event's records, newest first: swimmer(s) · meet · date · time, the current record (the first)
 * marked "Current". A row with an imported swim or relay links to it on its meet page, like a Top 10
 * row. The meet is a column beside the swimmer(s) (a line under them on phones), and a relay's four
 * swimmers share a line (wrapping on phones).
 */
function RecordHistoryCard({ event }: { event: TeamRecordHistoryEvent }) {
  return (
    <section
      id={recordHistoryCardId(event.gender, event.event)}
      // The records view sets data-highlighted on a card it jumps to, outlining it briefly.
      className="scroll-mt-20 overflow-hidden rounded-xl border border-border bg-background shadow-sm transition-[border-color,box-shadow] duration-700 data-[highlighted=true]:border-primary data-[highlighted=true]:ring-2 data-[highlighted=true]:ring-primary"
    >
      <h3 className="border-b border-border bg-fill-secondary/60 px-3.5 py-2.5 text-[15px] font-semibold text-foreground">
        {topTimesEventTitle(event)}
      </h3>
      {event.records.length === 0 ? (
        <p className="px-3.5 py-3 text-sm text-foreground-tertiary">No record yet.</p>
      ) : (
        <ol className="divide-y divide-border">
          {event.records.map((record, index) => {
            const season = record.isThisSeason
            const current = index === 0
            const href = recordHref(record)
            const nameClass = season ? "font-semibold text-accent" : "text-foreground"
            const labels = swimmerLabels(record)
            const row = (
              <>
                <div className="flex min-w-0 flex-1 flex-col sm:flex-row sm:gap-2.5">
                  <div className={`flex min-w-0 items-start gap-2 sm:shrink-0 ${event.relay ? "sm:w-[65%]" : "sm:w-[48%]"}`}>
                    {event.relay ? (
                      <span className={`min-w-0 sm:truncate ${nameClass}`}>{labels.join(", ")}</span>
                    ) : (
                      <span className={`min-w-0 truncate ${nameClass}`}>{labels[0]}</span>
                    )}
                    {current ? (
                      <span className="flex h-5 items-center">
                        <CurrentPill />
                      </span>
                    ) : null}
                  </div>
                  {record.meetName ? (
                    <span className={`min-w-0 truncate sm:flex-1 ${season ? "text-accent" : "text-foreground-secondary"}`}>
                      {record.meetName}
                    </span>
                  ) : null}
                </div>
                {/* Date then time on wider screens; on phones, where the meet sits under the name, the
                    date sits under the time instead, leaving the meet the date column's width. */}
                <div className="flex shrink-0 flex-col items-end sm:flex-row sm:items-start sm:gap-2.5">
                  {/* A fixed width ("Mar 29, 2019"), so the swimmer and meet columns line up row to row. */}
                  <span
                    className={`order-2 w-24 shrink-0 whitespace-nowrap text-right tabular-nums sm:order-1 ${season ? "font-semibold text-accent" : "text-foreground-tertiary"}`}
                  >
                    {recordDateLabel(record)}
                  </span>
                  <span
                    className={`order-1 w-[4.25rem] shrink-0 text-right font-mono tabular-nums sm:order-2 ${season ? "font-semibold text-accent" : "text-foreground"}`}
                  >
                    <ManualRecordMark manual={record.manual} />
                    {formatRecordTime(record.timeMs)}
                  </span>
                </div>
              </>
            )
            const rowClass = "flex w-full items-start gap-2.5 px-3.5 py-2 text-left text-sm"
            return (
              <li key={record.id}>
                {href ? (
                  <Link href={href} className={`${rowClass} transition-colors hover:bg-background-hover`}>
                    {row}
                  </Link>
                ) : (
                  <div className={rowClass}>{row}</div>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

/**
 * Every record event's history for a gender. Each gender is fetched once and kept, so flipping back
 * is instant (and the share menu's PDF is laid out from it with no wait).
 */
export function useAllRecordHistory(gender: "F" | "M", enabled: boolean) {
  const [cache, setCache] = useState<Partial<Record<"F" | "M", TeamAllRecordHistoryResponse>>>({})
  const [error, setError] = useState<{ gender: "F" | "M"; message: string } | null>(null)
  const data = cache[gender]

  useEffect(() => {
    if (data || !enabled) return
    let cancelled = false
    api
      .getAllRecordHistory(gender)
      .then((res) => !cancelled && setCache((prev) => ({ ...prev, [gender]: res })))
      .catch(
        (err: unknown) =>
          !cancelled &&
          setError({ gender, message: err instanceof Error ? err.message : "Couldn't load the record history" })
      )
    return () => {
      cancelled = true
    }
  }, [data, enabled, gender])

  return { data, error: error?.gender === gender && !data ? error.message : null }
}

/** Name widths per line, varied so the cards don't look stamped. */
const NAME_WIDTHS = ["w-28", "w-32", "w-24", "w-36", "w-28", "w-20", "w-32", "w-24"]
/** Rows per skeleton card, uneven like real histories. */
const CARD_ROWS = [6, 6, 4, 4, 7, 7]

/** Mirrors the board: a grid of event cards, each a title band over swimmer · meet · date · time lines. */
function RecordHistorySkeleton() {
  return (
    <div aria-busy className={GRID}>
      {CARD_ROWS.map((rows, card) => (
        <div key={card} className="overflow-hidden rounded-xl border border-border-secondary bg-background">
          <div className="border-b border-border-secondary bg-fill-secondary/60 px-3.5 py-3">
            <Skeleton className="h-4 w-36" />
          </div>
          <div className="divide-y divide-border-secondary">
            {Array.from({ length: rows }, (_, line) => (
              <div key={line} className="flex items-center gap-2.5 px-3.5 py-2.5">
                <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-row sm:gap-2.5">
                  <div className="flex items-center gap-2 sm:w-[48%] sm:shrink-0">
                    <Skeleton className={`h-3.5 ${NAME_WIDTHS[(line + card * 3) % NAME_WIDTHS.length]}`} />
                    {line === 0 ? <Skeleton className="h-3.5 w-12 rounded-full" /> : null}
                  </div>
                  <Skeleton className={`h-3.5 ${NAME_WIDTHS[(line + card * 3 + 5) % NAME_WIDTHS.length]}`} />
                </div>
                {/* Date then time; on phones the date sits under the time. */}
                <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center sm:gap-2.5">
                  <div className="order-2 flex w-24 justify-end sm:order-1">
                    <Skeleton className="h-3.5 w-20" />
                  </div>
                  <Skeleton className="order-1 h-3.5 w-12 sm:order-2" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

/** Every record event's history for one gender as one grid of cards, in records-table order. */
export default function RecordHistoryBoard({
  data,
  error,
}: {
  data: TeamAllRecordHistoryResponse | undefined
  error: string | null
}) {
  if (error) {
    return (
      <p role="alert" className="text-sm text-error">
        {error}
      </p>
    )
  }
  if (!data) return <RecordHistorySkeleton />

  // Runs of consecutive events of one kind, each its own grid: relays get full-width cards.
  const runs: TeamRecordHistoryEvent[][] = []
  for (const event of data.events) {
    const last = runs[runs.length - 1]
    if (last && last[0]!.relay === event.relay) last.push(event)
    else runs.push([event])
  }

  return (
    <div className="flex flex-col gap-3">
      {runs.map((run) => (
        <div key={`${run[0]!.gender}|${run[0]!.event}`} className={run[0]!.relay ? RELAY_GRID : GRID}>
          {run.map((event) => (
            <RecordHistoryCard key={`${event.gender}|${event.event}`} event={event} />
          ))}
        </div>
      ))}
    </div>
  )
}
