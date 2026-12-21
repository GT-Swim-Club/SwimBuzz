import Link from "next/link"
import type { ReactNode } from "react"
import { athletePreferredInitials, athletePreferredName } from "@swimbuzz/shared"
import type { QualifierAthlete, QualifierRow } from "@/lib/qualifiers/nationals-qualifiers"
import {
  lastNationalsPlaceHint,
  lastNationalsPlaceLabel,
  lastNationalsRankLabel,
  qualifierMarginLabel,
} from "@/lib/qualifiers/qualifier-events"
import { athletePath } from "@/lib/slug"
import { EventBadge } from "@/components/meet/EventBadge"
import { QualifierSwimRow } from "./QualifierSwimRow"
import { qualifierListAvatarClass, youPillClass } from "./qualifier-styles"

/**
 * The list layout, laid out like the qualifiers PDF: one card, the column labels atop it, then a
 * group per athlete (or event) — its name in a left column beside its swims on lg+, above them on
 * narrower screens — with a darker rule between groups and a subtle one between swims.
 */
export const qualifierListClass = "overflow-hidden rounded-xl border border-border bg-background"
/** A group: a full rule above each but the first, a step darker than the swims' (wrap the groups in one element). */
export const qualifierSectionClass =
  "scroll-mt-3 border-t border-border first:border-t-0 lg:grid"
/** The group name column's width on lg+: athletes' (avatar, name, You) or events' (badge, name, cut). */
export const athleteGroupCols = "lg:grid-cols-[13rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,1fr)]"
export const eventGroupCols = "lg:grid-cols-[16rem_minmax(0,1fr)] xl:grid-cols-[19rem_minmax(0,1fr)]"

/**
 * A swim row's columns on md+: lead (event or athlete) · Time · Margin · [last year's Nationals
 * place] · Meet · Date. Up to xl the number columns are sized to their contents and the meet takes
 * the slack; past that every column shares the extra width, the meet the biggest share. The place
 * column only when some swim has one.
 */
export function qualifierRowCols(showPlace: boolean) {
  return showPlace
    ? "md:grid-cols-[minmax(8rem,12rem)_5rem_5rem_4.5rem_minmax(0,1fr)_7rem] xl:grid-cols-[minmax(10rem,1.5fr)_minmax(5rem,1fr)_minmax(5rem,1fr)_minmax(4.5rem,1fr)_minmax(10rem,3fr)_minmax(7rem,1fr)]"
    : "md:grid-cols-[minmax(8rem,12rem)_5rem_5rem_minmax(0,1fr)_7rem] xl:grid-cols-[minmax(10rem,1.5fr)_minmax(5rem,1fr)_minmax(5rem,1fr)_minmax(10rem,3fr)_minmax(7rem,1fr)]"
}

/**
 * The year naming the last-Nationals place column ("’26 Rank"), or null to leave the column out:
 * no year, or none of these swims has a place.
 */
export function rankColumnYear(year: number | null, swims: QualifierRow[]): number | null {
  return year && swims.some((swim) => swim.lastNationalsPlace != null) ? year : null
}

const rowGridClass = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 max-sm:px-3 md:gap-x-2"

/**
 * A swim row on the list's columns, 22px lines so the group's name beside it lines up with its
 * first. Phones get two lines per swim: label and time (with the margin), then meet · short date
 * beside the rank — wrapping onto another line rather than cutting a long meet name short.
 */
export function swimRowClass(cols: string) {
  return `${rowGridClass} ${cols} border-t border-border-subtle py-2 leading-[22px] transition-colors duration-200 first:border-t-0`
}

const cellClass = "min-w-0 truncate text-[15px]"
export const swimLeadCellClass = `${cellClass} font-medium text-foreground`
const metaCellClass = `${cellClass} text-foreground-secondary max-md:row-start-2 max-md:text-[13px]`

/** "Nov 7, 2026" → "Nov 7": phones show the meet's date without its year. */
function shortSwimDate(date: string) {
  return date.replace(/,\s*\d{4}$/, "")
}

/** "’26 Rank 9th": the place at last year's Nationals on phones, which have no column labels. */
function LastNationalsRank({ year, place }: { year: number; place: string }) {
  return (
    <>
      <span className="text-[13px] font-normal text-foreground-tertiary">{lastNationalsRankLabel(year)}</span>{" "}
      {place}
    </>
  )
}

/**
 * A swim's cells after its label: time, margin under the cut, where it would have placed at last
 * year's Nationals (when `rankYear` shows that column), meet and date.
 */
export function SwimCells({ swim, rankYear }: { swim: QualifierRow; rankYear: number | null }) {
  const margin = qualifierMarginLabel(swim)
  const place = lastNationalsPlaceLabel(swim)
  return (
    <>
      <span className="whitespace-nowrap font-mono text-[15px] font-semibold tabular-nums text-foreground text-right max-md:col-start-2 max-md:row-start-1">
        {swim.time}
        <span className="ml-1.5 text-[13px] font-medium text-success-text md:hidden">{margin}</span>
      </span>
      <span className="whitespace-nowrap text-right font-mono text-[15px] font-medium tabular-nums text-success-text max-md:hidden">
        {margin}
      </span>
      {rankYear ? (
        <span
          title={place ? lastNationalsPlaceHint(rankYear) : undefined}
          className="whitespace-nowrap text-right text-[15px] tabular-nums text-foreground-secondary max-md:col-start-2 max-md:row-start-2 max-md:self-start max-md:text-[13px]"
        >
          {place ? (
            <span className="md:hidden">
              <LastNationalsRank year={rankYear} place={place} />
            </span>
          ) : null}
          <span className="max-md:hidden">{place ?? "—"}</span>
        </span>
      ) : null}
      <span
        className={`${metaCellClass} max-md:col-start-1 max-md:whitespace-normal md:pl-3 xl:pl-12 ${rankYear ? "" : "max-md:col-span-2"}`}
      >
        {swim.meetName || "Qualifying swim"}
        {/* Non-breaking, so a wrap carries the meet's last word down with the date rather than
            leaving a dangling "·". */}
        {swim.date ? (
          <span className="whitespace-nowrap md:hidden">{`\u00a0·\u00a0${shortSwimDate(swim.date)}`}</span>
        ) : null}
      </span>
      <span className={`${metaCellClass} text-right max-md:hidden`}>{swim.date || "—"}</span>
    </>
  )
}

const columnLabelClass = "truncate text-[11px] font-semibold uppercase tracking-wide text-foreground-tertiary"

/**
 * The column labels atop the list (md+; phones' rows name their numbers inline), in small grey caps
 * over a rule like the PDF's: the groups' label over the name column on lg+, then the swim rows'.
 */
export function QualifierColumnLabels({
  groupLabel,
  leadLabel,
  groupCols,
  cols,
  rankYear,
}: {
  groupLabel: string
  leadLabel: string
  groupCols: string
  cols: string
  rankYear: number | null
}) {
  return (
    <div className={`border-b border-border max-md:hidden lg:grid ${groupCols}`}>
      <span className={`${columnLabelClass} py-2.5 pl-4 max-lg:hidden`}>{groupLabel}</span>
      <div className={`${rowGridClass} ${cols} py-2.5`}>
        <span className={columnLabelClass}>{leadLabel}</span>
        <span className={`${columnLabelClass} text-right`}>Time</span>
        <span className={`${columnLabelClass} text-right`}>Margin</span>
        {rankYear ? (
          <span className={`${columnLabelClass} text-right`} title={lastNationalsPlaceHint(rankYear)}>
            {lastNationalsRankLabel(rankYear)}
          </span>
        ) : null}
        <span className={`${columnLabelClass} pl-3 xl:pl-12`}>Meet</span>
        <span className={`${columnLabelClass} text-right`}>Date</span>
      </div>
    </div>
  )
}

/**
 * A group's name: in the left column on lg+, on the line of its first swim (a 22px line, so taller
 * avatars and badges hang over it without growing the row); above its swims on narrower screens.
 * `href` links it (an athlete's page), washing just its line with the hover background (not the
 * column's full height).
 */
export function QualifierGroupName({ href, children }: { href?: string; children: ReactNode }) {
  const cellClass = "block min-w-0 px-4 pb-1.5 pt-3.5 max-sm:px-3 lg:self-start lg:py-2 lg:pr-2"
  const line = <span className="flex h-[22px] min-w-0 items-center gap-2.5">{children}</span>
  return href ? (
    <Link href={href} className={`${cellClass} text-foreground transition-colors hover:bg-background-hover`}>
      {line}
    </Link>
  ) : (
    <div className={cellClass}>{line}</div>
  )
}

/** An event group's name, as the PDF's: its badge, name and (in grey) its cut. */
export function QualifierEventName({
  number,
  title,
  cut,
}: {
  number: number | null | undefined
  title: string
  cut: string | null | undefined
}) {
  return (
    <>
      {number ? <EventBadge number={number} compact={false} /> : null}
      <span className="truncate text-[15px] font-semibold text-foreground">{title}</span>
      {cut ? (
        <span className="min-w-0 max-w-[50%] shrink-0 truncate whitespace-nowrap text-[13px] text-foreground-secondary" title={cut}>
          {cut}
        </span>
      ) : null}
    </>
  )
}

/** Qualifiers by athlete in the list layout: each athlete's name beside their cuts, a row per cut. */
export default function QualifiersList({
  qualifiers,
  currentAthleteId,
  anchorIds,
  lastNationalsYear,
}: {
  qualifiers: QualifierAthlete[]
  currentAthleteId: string | null
  /** The A–Z rail's targets: an athlete id → the element id to give their section. */
  anchorIds: Map<string, string>
  /** The year of last season's Nationals that the rank column ranks against. */
  lastNationalsYear: number | null
}) {
  const rankYear = rankColumnYear(
    lastNationalsYear,
    qualifiers.flatMap((athlete) => athlete.events)
  )
  const cols = qualifierRowCols(rankYear != null)
  return (
    <div className={qualifierListClass}>
      <QualifierColumnLabels
        groupLabel="Athlete"
        leadLabel="Event"
        groupCols={athleteGroupCols}
        cols={cols}
        rankYear={rankYear}
      />
      <div>
        {qualifiers.map((athlete) => {
          const isMe = athlete.athleteId === currentAthleteId
          return (
            <section
              key={athlete.athleteId}
              id={anchorIds.get(athlete.athleteId)}
              className={`${qualifierSectionClass} ${athleteGroupCols}`}
            >
              <QualifierGroupName href={athletePath(athlete.athleteSlug ?? athlete.athleteId)}>
                <span className={qualifierListAvatarClass}>{athletePreferredInitials(athlete)}</span>
                <span className="truncate text-[15px] font-semibold">{athletePreferredName(athlete)}</span>
                {isMe ? <span className={youPillClass}>You</span> : null}
              </QualifierGroupName>
              <div className="min-w-0">
                {athlete.events.map((event) => (
                  <QualifierSwimRow key={event.id} swim={event} className={swimRowClass(cols)}>
                    <span className={`flex items-center gap-2 ${swimLeadCellClass}`}>
                      {event.eventNumber ? <EventBadge number={event.eventNumber} compact /> : null}
                      <span className="truncate">{event.event}</span>
                    </span>
                    <SwimCells swim={event} rankYear={rankYear} />
                  </QualifierSwimRow>
                ))}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
