"use client"

import { useEffect, useRef } from "react"
import { useSearchParams } from "next/navigation"
import {
  isTopTimesMode,
  MANUAL_RECORD_NOTE,
  RECORD_MARK,
  recordMarkNote,
  tableRecords,
  RECORD_EVENTS,
  type RecordEventDef,
  type RecordGender,
  type TeamRecordsResponse,
  type TopTimesMode,
} from "@swimbuzz/shared"
import { SegmentedToggle, segmentedOptionClass } from "@/components/ui/SegmentedToggle"
import RecordsTable from "./RecordsTable"
import RecordsList from "./RecordsList"
import RecordHistoryBoard, { recordHistoryCardId, useAllRecordHistory } from "./RecordHistoryBoard"
import ShareRecordsButton from "./ShareRecordsButton"
import TopTimesBoard, { useAllTopTimes } from "./TopTimesBoard"

type PageView = "records" | "top" | "history"

const VIEWS: Array<{ value: PageView; label: string }> = [
  { value: "records", label: "Records" },
  { value: "top", label: "Top 10" },
  { value: "history", label: "History" },
]

function pageView(value: string | null): PageView {
  return value === "top" || value === "history" ? value : "records"
}

/** How long a card jumped to from the records view stays outlined. */
const HIGHLIGHT_MS = 1600

const GENDERS = [
  { value: "F", label: "Women" },
  { value: "M", label: "Men" },
] as const

const MODES: Array<{ value: TopTimesMode; label: string }> = [
  { value: "performers", label: "Performers" },
  { value: "performances", label: "Performances" },
]

/** What the gold "*" on a time means ("*Unverified"), beside the share button. */
function MarkNote({ note }: { note: string | null }) {
  return (
    <span className="mr-1.5 whitespace-nowrap text-xs font-normal normal-case tracking-normal text-foreground-secondary">
      <span className="text-accent">{RECORD_MARK}</span>
      {note ?? MANUAL_RECORD_NOTE}
    </span>
  )
}

/**
 * The records page: the club's records sheet (Women's · Event · Men's) on wide screens, one gender
 * at a time on phones — or, under Top 10, every event's top 10 for one gender as cards, or under
 * History, every event's records newest first as cards. Records come only from imported meet results
 * and the records sheet, so the page is read-only; an event's name jumps to its history card. The
 * view, gender, mode and jumped-to event live in the URL
 * (?view=top&gender=M&mode=performances, ?view=history&event=50%20Freestyle).
 */
export default function RecordsView({ initial }: { initial: TeamRecordsResponse }) {
  const searchParams = useSearchParams()
  const view = pageView(searchParams.get("view"))
  const gender: "F" | "M" = searchParams.get("gender") === "M" ? "M" : "F"
  const modeParam = searchParams.get("mode")
  const mode: TopTimesMode = isTopTimesMode(modeParam) ? modeParam : "performers"
  // The history card to scroll to: its event's label ("50 Freestyle", "Mixed 200 Free Relay").
  const eventParam = searchParams.get("event")
  const topTimes = useAllTopTimes(gender, mode, view === "top")
  const history = useAllRecordHistory(gender, view === "history")
  const scrolledRef = useRef<string | null>(null)

  /** Defaults drop out of the URL, so the plain records page stays /records. */
  function writeParams(changes: Array<[key: "view" | "gender" | "mode" | "event", value: string | null]>, push = false) {
    const params = new URLSearchParams(searchParams.toString())
    for (const [key, value] of changes) {
      if (value === null) params.delete(key)
      else params.set(key, value)
    }
    const query = params.toString()
    const url = query ? `/records?${query}` : "/records"
    if (push) window.history.pushState(null, "", url)
    else window.history.replaceState(null, "", url)
  }

  function setParam(key: "view" | "gender" | "mode", value: string, fallback: string) {
    // A jumped-to event only matters until the view or gender changes.
    writeParams([
      [key, value === fallback ? null : value],
      ...(key === "mode" ? [] : [["event", null] as ["event", null]]),
    ])
  }

  /** An event's name in the records view: its history card, in History (Back returns to the records). */
  function openHistory(def: RecordEventDef, recordGender: RecordGender) {
    const nextGender = recordGender === "X" ? gender : recordGender
    writeParams(
      [
        ["view", "history"],
        ["gender", nextGender === "F" ? null : nextGender],
        ["event", def.label],
      ],
      true
    )
  }

  // Once History has loaded, scroll the jumped-to card into view (once per jump) and outline it briefly.
  const target = view === "history" && eventParam ? RECORD_EVENTS.find((def) => def.label === eventParam) : undefined
  const targetId = target ? recordHistoryCardId(target.genders.includes("X") ? "X" : gender, target.event) : null
  useEffect(() => {
    if (view !== "history") {
      scrolledRef.current = null
      return
    }
    if (!targetId || !history.data || scrolledRef.current === targetId) return
    scrolledRef.current = targetId
    const card = document.getElementById(targetId)
    if (!card) return
    card.scrollIntoView({ behavior: "smooth", block: "start" })
    card.dataset.highlighted = "true"
    const clear = () => delete card.dataset.highlighted
    const timer = window.setTimeout(clear, HIGHLIGHT_MS)
    return () => {
      window.clearTimeout(timer)
      clear()
    }
  }, [view, targetId, history.data])
  const note = recordMarkNote(
    view === "top"
      ? (topTimes.data?.events ?? []).flatMap((event) => event.times)
      : view === "history"
        ? (history.data?.events ?? []).flatMap((event) => event.records)
        : tableRecords(initial.rows)
  )
  const recordsShare = (
    <>
      <MarkNote note={note} />
      <ShareRecordsButton rows={initial.rows} lastSwimDate={initial.lastSwimDate} />
    </>
  )

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <SegmentedToggle
          selectedIndex={VIEWS.findIndex((v) => v.value === view)}
          fullWidth
          className="basis-full rounded-lg border border-border bg-background sm:basis-auto sm:w-80"
        >
          {VIEWS.map((v) => (
            <button
              key={v.value}
              type="button"
              aria-pressed={v.value === view}
              onClick={() => setParam("view", v.value, "records")}
              className={segmentedOptionClass}
            >
              {v.label}
            </button>
          ))}
        </SegmentedToggle>

        {view === "top" || view === "history" ? (
          <>
            <SegmentedToggle
              selectedIndex={GENDERS.findIndex((g) => g.value === gender)}
              fullWidth
              className="min-w-0 flex-1 rounded-lg border border-border bg-background sm:w-44 sm:flex-none"
            >
              {GENDERS.map((g) => (
                <button
                  key={g.value}
                  type="button"
                  aria-pressed={g.value === gender}
                  onClick={() => setParam("gender", g.value, "F")}
                  className={segmentedOptionClass}
                >
                  {g.label}
                </button>
              ))}
            </SegmentedToggle>
            {view === "top" ? (
            <SegmentedToggle
              selectedIndex={MODES.findIndex((m) => m.value === mode)}
              fullWidth
              className="order-last basis-full rounded-lg border border-border bg-background sm:order-none sm:basis-auto sm:w-72"
            >
              {MODES.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  aria-pressed={m.value === mode}
                  onClick={() => setParam("mode", m.value, "performers")}
                  className={segmentedOptionClass}
                >
                  {m.label}
                </button>
              ))}
            </SegmentedToggle>
            ) : null}
            <div className="ml-auto flex items-center gap-1">
              <MarkNote note={note} />
              {view === "top" ? (
                <ShareRecordsButton
                  rows={initial.rows}
                  lastSwimDate={initial.lastSwimDate}
                  topTimes={{ gender, mode, data: topTimes.data }}
                />
              ) : (
                <ShareRecordsButton
                  rows={initial.rows}
                  lastSwimDate={initial.lastSwimDate}
                  history={{ gender, data: history.data }}
                />
              )}
            </div>
          </>
        ) : (
          // Above the sheet table (lg+); the phone list keeps them in its own gender toolbar.
          <div className="ml-auto hidden items-center gap-1 lg:flex">{recordsShare}</div>
        )}
      </div>

      {view === "top" ? (
        <TopTimesBoard data={topTimes.data} error={topTimes.error} />
      ) : view === "history" ? (
        <RecordHistoryBoard data={history.data} error={history.error} />
      ) : (
        <>
          <RecordsTable rows={initial.rows} onOpenHistory={openHistory} />
          <RecordsList
            rows={initial.rows}
            gender={gender}
            onGenderChange={(next) => setParam("gender", next, "F")}
            action={recordsShare}
            onOpenHistory={openHistory}
          />
        </>
      )}
    </>
  )
}
