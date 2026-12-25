"use client"

import { useState, type ReactNode } from "react"
import { IntrasquadBadge } from "@/components/meet/MeetUnofficialContext"
import { type IntrasquadSettings, currentSeason, formatMeetDateRange, formatSeasonLabel } from "@swimbuzz/shared"
import { RelativeDateRange, eventDaysAhead, useTodayKey, wholeWeeks } from "@/components/ui/RelativeDate"
import MeetGalleryCard, { MeetCardRows } from "./MeetGalleryCard"
import MeetListTable, { type MeetListRow } from "./MeetListTable"
import EditMeetButton from "./EditMeetButton"
import { type MeetFormState } from "./MeetFields"
import { meetPath } from "@/lib/slug"
import MeetCountdown from "@/components/meet/MeetCountdown"
import { toDateInput, toTimeInput } from "@/lib/date-input"
import { useMeetsFilters } from "./use-meets-filters"
import { useListLayout } from "@/components/ui/ListLayout"

/** Gray "No results" pill after a past meet's name in the List view, until its results are imported. */
function NoResultsBadge() {
  return (
    <span
      title="Results haven't been imported yet"
      className="inline-flex items-center rounded-full border border-border bg-fill px-2 py-0.5 text-xs font-semibold uppercase tracking-[0.08em] text-foreground-secondary"
    >
      No results
    </span>
  )
}

export type MeetListItem = {
  id: string
  slug: string | null
  name: string
  location: string | null
  school: string | null
  /** An intrasquad. */
  unofficial: boolean
  scoreByGender: boolean
  /** Its season's Nationals meet (staff edit dialog's switch). */
  nationals: boolean
  intrasquad: IntrasquadSettings | null
  startsAt: Date
  endsAt: Date | null
  hasStartTime: boolean
  timeZone: string
  course: MeetFormState["course"]
  season: string
  iconUrl: string | null
  bannerUrl: string | null
  packetUrl: string | null
  psychSheetUrl: string | null
  heatSheetUrl: string | null
  resultsUrl: string | null
  /** Points by place as written ("20, 17, 16"), empty when unset — so the edit dialog matches the meet page's. */
  scoringIndividual: string
  scoringRelay: string
  /** Still upcoming or in progress (its last day hasn't passed in the meet's zone). */
  upcoming: boolean
  /** The viewer's athlete swam in this meet. */
  mine: boolean
  /** Has swims or relay results — the delete dialog then asks what to remove. */
  hasSwims: boolean
}

/** Whether a meet's name, location or school contains the search, ignoring case. */
function matchesSearch(m: MeetListItem, query: string): boolean {
  const q = query.toLowerCase()
  return [m.name, m.location, m.school].some((text) => text?.toLowerCase().includes(q))
}

function meetFormInitial(m: MeetListItem): MeetFormState {
  return {
    name: m.name,
    location: m.location ?? "",
    startDate: toDateInput(m.startsAt, m.timeZone),
    startTime: m.hasStartTime ? toTimeInput(m.startsAt, m.timeZone) : "",
    timeZone: m.timeZone,
    endDate: toDateInput(m.endsAt, m.timeZone),
    course: m.course,
    season: m.season,
    school: m.school ?? "",
    unofficial: m.unofficial,
    scoreByGender: m.scoreByGender,
    nationals: m.nationals,
    intrasquad: m.intrasquad,
    iconUrl: m.iconUrl ?? "",
    bannerUrl: m.bannerUrl ?? "",
    packetUrl: m.packetUrl ?? "",
    psychSheetUrl: m.psychSheetUrl ?? "",
    heatSheetUrl: m.heatSheetUrl ?? "",
    resultsUrl: m.resultsUrl ?? "",
    scoringIndividual: m.scoringIndividual,
    scoringRelay: m.scoringRelay,
  }
}

function relativeAhead(days: number) {
  if (days <= 0) return "Today"
  if (days === 1) return "Tomorrow"
  if (days < 14) return `in ${days} days`
  return `in ${wholeWeeks(days)} weeks`
}

function relativeAgo(days: number) {
  if (days <= 0) return "today"
  if (days === 1) return "yesterday"
  if (days < 14) return `${days} days ago`
  if (days < 60) return `${Math.round(days / 7)} weeks ago`
  const months = Math.round(days / 30.4)
  if (months < 12) return `${months} months ago`
  const years = Math.round(months / 12)
  return years === 1 ? "last year" : `${years} years ago`
}

/** "Upcoming · in 10 days" / "Last meet · 2 weeks ago" — relative part is client-only (viewer's day). */
function CardEyebrow({ meet, past }: { meet: MeetListItem; past: boolean }) {
  const todayKey = useTodayKey()
  const days = eventDaysAhead(meet.startsAt, meet.timeZone, todayKey)
  const label = past ? "Last meet" : "Upcoming"
  const relative = days === null ? null : past ? relativeAgo(-days) : relativeAhead(days)
  return (
    <div
      className={`text-[length:clamp(11px,9px+0.15cqw+0.08vw,15px)] font-semibold uppercase tracking-[0.16em] ${past ? "text-white/85" : "text-accent-on-image"}`}
    >
      {relative ? `${label} · ${relative}` : label}
    </div>
  )
}

/** "in 10 days" for a list row's meta line — client-only, like CardEyebrow. */
function RowCountdown({ meet }: { meet: MeetListItem }) {
  const days = eventDaysAhead(meet.startsAt, meet.timeZone, useTodayKey())
  if (days === null) return null
  return <span className="text-accent">{relativeAhead(days)}</span>
}

type CardKind = "upcoming" | "past" | "last"

const sectionHeadingClass = "text-sm font-medium uppercase tracking-wide text-foreground-secondary"

/** Past seasons dropdown beside the heading, newest first; reads like the heading's text with a chevron. */
function PastSeasonSelect({
  seasons,
  value,
  onChange,
}: {
  seasons: string[]
  value: string
  onChange: (season: string) => void
}) {
  return (
    // globals.css draws every native select's chevron (and its right padding).
    <select
      aria-label="Past season"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-7 cursor-pointer rounded-md bg-transparent pl-2 text-sm tabular-nums text-foreground-secondary transition-colors hover:bg-background-hover hover:text-foreground pointer-coarse:h-9"
    >
      {seasons.map((season) => (
        <option key={season} value={season}>
          {formatSeasonLabel(season)}
        </option>
      ))}
    </select>
  )
}

/**
 * The hover wash is a gradient layer, not a background color, so it lands on
 * top of the glass fill a card gives its actions when it pins them top right.
 */
const editOnImageClass =
  "flex h-[2.57em] w-[2.57em] items-center justify-center rounded-[0.57em] border border-white/30 bg-linear-to-b from-transparent to-transparent text-white transition-colors hover:from-white/12 hover:to-white/12"
/** Action icons are sized in `em` off the card's scaling action font size. */
const actionIconClass = "h-[1.15em] w-[1.15em]"

export default function MeetsClientWrapper({
  meets,
  seasonOptions,
  isCoach,
  canScope,
}: {
  meets: MeetListItem[]
  seasonOptions: string[]
  isCoach: boolean
  /** Whether the viewer has a linked athlete, i.e. "My meets" means something. */
  canScope: boolean
}) {
  const filters = useMeetsFilters()
  const { query } = filters
  const { layout } = useListLayout()
  const [pastSeason, setPastSeason] = useState<string | null>(null)
  const scope =
    (filters.scope === "mine" && canScope) || (filters.scope === "no-results" && isCoach) ? filters.scope : "all"
  const found = query ? meets.filter((m) => matchesSearch(m, query)) : meets
  const pool =
    scope === "mine"
      ? found.filter((m) => m.mine)
      : scope === "no-results"
        ? found.filter((m) => !m.upcoming && !m.hasSwims)
        : found
  const upcoming = pool.filter((m) => m.upcoming).sort((a, b) => +new Date(a.startsAt) - +new Date(b.startsAt))
  const past = pool.filter((m) => !m.upcoming).sort((a, b) => +new Date(b.startsAt) - +new Date(a.startsAt))

  // With nothing upcoming, the gallery gives the most recent meet its own
  // "Last meet" section (unless searching) and drops it from the past list
  // below. The list keeps it in place — a lone row wouldn't stand out anyway.
  const lastMeet =
    layout === "gallery" && !query && scope !== "no-results" && upcoming.length === 0 ? past[0] : undefined
  const pastInView = past.filter((m) => m !== lastMeet)
  // The current season leads with what's coming up (soonest first), then what
  // already happened (latest first); older seasons follow below.
  const headlineSeason = currentSeason()
  const seasonPast = pastInView.filter((m) => m.season === headlineSeason)
  const olderPast = pastInView.filter((m) => m.season !== headlineSeason)
  // By default past seasons show one at a time, picked from the section heading's dropdown. While
  // searching or filtering, every season with a match gets its own section instead, newest first,
  // so no match hides behind the dropdown.
  const pastSeasons = [...new Set(olderPast.map((m) => m.season))].sort().reverse()
  const groupBySeason = query !== "" || scope !== "all"
  const pageSeason = pastSeason && pastSeasons.includes(pastSeason) ? pastSeason : pastSeasons[0]
  const shownPastSeasons = groupBySeason ? pastSeasons : pastSeasons.filter((season) => season === pageSeason)
  const sections: {
    key: string
    label: string
    aside?: ReactNode
    groups: { kind: CardKind; items: MeetListItem[] }[]
  }[] = [
    { key: "last", label: "Last meet", groups: [{ kind: "last" as const, items: lastMeet ? [lastMeet] : [] }] },
    {
      key: "season",
      label: formatSeasonLabel(headlineSeason),
      groups: [
        { kind: "upcoming" as const, items: upcoming },
        { kind: "past" as const, items: seasonPast },
      ],
    },
    ...shownPastSeasons.map((season) => ({
      key: groupBySeason ? `past-${season}` : "past",
      // With one past season the heading names it; with more, the dropdown beside it does.
      label: groupBySeason
        ? formatSeasonLabel(season)
        : pastSeasons.length > 1
          ? "Past seasons"
          : `Past seasons · ${formatSeasonLabel(season)}`,
      aside:
        !groupBySeason && pastSeasons.length > 1 ? (
          <PastSeasonSelect seasons={pastSeasons} value={season} onChange={setPastSeason} />
        ) : undefined,
      groups: [{ kind: "past" as const, items: olderPast.filter((m) => m.season === season) }],
    })),
  ]
    .map((s) => ({ ...s, groups: s.groups.filter((g) => g.items.length > 0) }))
    .filter((s) => s.groups.length > 0)

  function renderCard(m: MeetListItem, kind: CardKind, rowSize: number) {
    const href = meetPath(m.slug ?? m.id)
    const dateText = formatMeetDateRange(m.startsAt, m.endsAt, m.timeZone)
    return (
      <MeetGalleryCard
        name={m.name}
        href={href}
        bannerUrl={m.bannerUrl}
        iconUrl={m.iconUrl}
        eyebrow={kind !== "past" ? <CardEyebrow meet={m} past={kind === "last"} /> : undefined}
        dateLine={
          kind === "upcoming" || kind === "last" ? (
            dateText
          ) : (
            <RelativeDateRange startsAt={m.startsAt} endsAt={m.endsAt} timeZone={m.timeZone} />
          )
        }
        location={[m.location, m.school, m.unofficial ? "Intrasquad" : null].filter(Boolean).join(" · ")}
        stackMeta={rowSize >= 3}
        badge={kind === "upcoming" && m.hasStartTime ? <MeetCountdown startsAt={m.startsAt} variant="glass" /> : null}
        actions={
          isCoach && (
            <EditMeetButton
              meetId={m.id}
              initial={meetFormInitial(m)}
              seasons={seasonOptions}
              hasSwims={m.hasSwims}
              className={editOnImageClass}
              iconClassName={actionIconClass}
            />
          )
        }
      />
    )
  }

  function listRow(m: MeetListItem): MeetListRow {
    return {
      id: m.id,
      name: m.name,
      href: meetPath(m.slug ?? m.id),
      iconUrl: m.iconUrl,
      bannerUrl: m.bannerUrl,
      date: formatMeetDateRange(m.startsAt, m.endsAt, m.timeZone),
      location: [m.location, m.school].filter(Boolean).join(" · "),
      status: m.upcoming ? <RowCountdown meet={m} /> : undefined,
      nameBadge:
        m.unofficial || (!m.upcoming && !m.hasSwims) ? (
          <span className="flex items-center gap-1.5">
            {m.unofficial && <IntrasquadBadge />}
            {!m.upcoming && !m.hasSwims && <NoResultsBadge />}
          </span>
        ) : undefined,
      actions: isCoach && (
        <EditMeetButton meetId={m.id} initial={meetFormInitial(m)} seasons={seasonOptions} hasSwims={m.hasSwims} />
      ),
    }
  }

  if (sections.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-background px-4 py-12 text-center text-sm text-foreground-secondary">
        {query
          ? "No meets match your search."
          : scope === "no-results"
            ? "Every past meet has results."
            : scope === "mine"
              ? "No meets match these filters."
            : `No meets yet.${isCoach ? " Create one to start tracking results." : ""}`}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-8">
      {sections.map((s) => (
        <section key={s.key} className="flex flex-col gap-3">
          {s.aside ? (
            // The dropdown is taller than the heading; -my keeps the gap to the list the same.
            <div className="-my-1 flex items-center gap-3">
              <h2 className={sectionHeadingClass}>{s.label}</h2>
              {s.aside}
            </div>
          ) : (
            <h2 className={sectionHeadingClass}>{s.label}</h2>
          )}
          {layout === "list" ? (
            <MeetListTable
              rows={s.groups.flatMap((g) => g.items.map(listRow))}
              actions={isCoach ? "edit" : "none"}
            />
          ) : (
            // Upcoming cards keep their own rows so they stay large beside past ones.
            <div className="flex flex-col gap-4">
              {s.groups.map((g) => (
                <MeetCardRows
                  key={g.kind}
                  items={g.items}
                  renderCard={(m, rowSize) => renderCard(m, g.kind, rowSize)}
                />
              ))}
            </div>
          )}
        </section>
      ))}
    </div>
  )
}
