"use client"

import { useState } from "react"
import { athletePreferredName } from "@swimbuzz/shared"
import { EventBadge } from "@/components/meet/EventBadge"
import {
  eventGroupTitle,
  lastNationalsPlaceDetail,
  qualifierCountLabel,
  qualifierMarginLabel,
  type QualifierEventGroup,
} from "@/lib/qualifiers/qualifier-events"
import { GallerySwimTime, QualifierSwimRow, SwimDetailPanel } from "./QualifierSwimRow"
import { galleryCardClass, galleryRowClass, moreButtonClass } from "./QualifierGalleryCard"

const VISIBLE_SWIMS = 4

/** Qualifiers by event in the gallery layout: the event, then its fastest qualifiers (expandable). */
export default function QualifierEventCard({
  group,
  anchorId,
  splitGender,
  currentAthleteId,
  lastNationalsYear,
}: {
  group: QualifierEventGroup
  /** The jump rail's target id, on a numbered event. */
  anchorId?: string
  splitGender: boolean
  currentAthleteId: string | null
  /** The year of last season's Nationals that a swim's rank is against. */
  lastNationalsYear: number | null
}) {
  const [showAll, setShowAll] = useState(false)
  const swims = showAll ? group.swims : group.swims.slice(0, VISIBLE_SWIMS)

  return (
    <div id={anchorId} className={`@container scroll-mt-3 ${galleryCardClass} bg-background`}>
      {/* A narrow card (phones) puts the cut and count under the event, so its name isn't cut. */}
      <div className="flex min-w-0 flex-col items-start gap-1 @xs:flex-row @xs:items-center @xs:justify-between @xs:gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {group.eventNumber ? <EventBadge number={group.eventNumber} /> : null}
          <h3 className="min-w-0 truncate text-[15px] font-semibold leading-5 text-foreground">
            {eventGroupTitle(group, splitGender)}
          </h3>
        </div>
        <p className="shrink-0 whitespace-nowrap text-xs text-foreground-secondary @xs:text-right">
          {group.cut} · {qualifierCountLabel(group.swims.length)}
        </p>
      </div>

      <div className="mt-3 flex flex-col gap-1">
        {swims.map(({ athlete, swim }) => {
          const name = athletePreferredName(athlete)
          const isMe = athlete.athleteId === currentAthleteId
          return (
            <QualifierSwimRow
              key={swim.id}
              swim={swim}
              highlight={isMe}
              className={galleryRowClass}
              ariaLabel={`${name}${isMe ? " (you)" : ""}, ${swim.time}, margin ${qualifierMarginLabel(swim)}, ${swim.meetName || "qualifying swim"}, ${swim.date || "date unavailable"}`}
            >
              <span className="min-w-0 truncate text-sm font-medium text-foreground-secondary">
                {name}
              </span>
              <GallerySwimTime swim={swim} />
              <SwimDetailPanel
                details={[
                  ["Athlete", name],
                  ["Meet", swim.meetName || "—"],
                  ["Date", swim.date || "—"],
                  ["Time", swim.time || "—"],
                  ["Standard", swim.cut || "—"],
                  ["Margin", qualifierMarginLabel(swim)],
                  ...lastNationalsPlaceDetail(swim, lastNationalsYear),
                ]}
              />
            </QualifierSwimRow>
          )
        })}
        {group.swims.length > VISIBLE_SWIMS ? (
          <button type="button" onClick={() => setShowAll(!showAll)} className={moreButtonClass}>
            {showAll ? "Show less" : `+${group.swims.length - VISIBLE_SWIMS} more`}
          </button>
        ) : null}
      </div>
    </div>
  )
}
