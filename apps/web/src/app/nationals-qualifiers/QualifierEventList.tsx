import { athletePreferredName } from "@swimbuzz/shared"
import { eventGroupTitle, type QualifierEventItem } from "@/lib/qualifiers/qualifier-events"
import { RelayListSection } from "./NationalsRelays"
import { QualifierSwimRow } from "./QualifierSwimRow"
import {
  eventGroupCols,
  QualifierColumnLabels,
  QualifierEventName,
  QualifierGroupName,
  qualifierListClass,
  qualifierRowCols,
  qualifierSectionClass,
  rankColumnYear,
  SwimCells,
  swimLeadCellClass,
  swimRowClass,
} from "./QualifiersList"
import { youPillClass } from "./qualifier-styles"

/**
 * Qualifiers by event in the list layout: each event's badge, name and cut beside its swims
 * (fastest first), with each relay event and our fastest relay in it where it's swum.
 */
export default function QualifierEventList({
  items,
  anchorIds,
  splitGender,
  currentAthleteId,
  lastNationalsYear,
}: {
  items: QualifierEventItem[]
  /** The jump rail's targets: an item key → the element id to give its section. */
  anchorIds: Map<string, string>
  splitGender: boolean
  currentAthleteId: string | null
  /** The year of last season's Nationals that the rank column ranks against. */
  lastNationalsYear: number | null
}) {
  const rankYear = rankColumnYear(
    lastNationalsYear,
    items.flatMap((item) => (item.kind === "event" ? item.group.swims.map(({ swim }) => swim) : []))
  )
  const cols = qualifierRowCols(rankYear != null)
  return (
    <div className={qualifierListClass}>
      <QualifierColumnLabels
        groupLabel="Event"
        leadLabel="Athlete"
        groupCols={eventGroupCols}
        cols={cols}
        rankYear={rankYear}
      />
      <div>
        {items.map((item) => {
          if (item.kind === "relay") {
            return <RelayListSection key={item.key} relay={item.relay} splitGender={splitGender} rankYear={rankYear} />
          }
          const group = item.group
          return (
            <section key={item.key} id={anchorIds.get(item.key)} className={`${qualifierSectionClass} ${eventGroupCols}`}>
              <QualifierGroupName>
                <QualifierEventName number={group.eventNumber} title={eventGroupTitle(group, splitGender)} cut={group.cut} />
              </QualifierGroupName>
              <div className="min-w-0">
                {group.swims.map(({ athlete, swim }) => {
                  const isMe = athlete.athleteId === currentAthleteId
                  return (
                    <QualifierSwimRow key={swim.id} swim={swim} className={swimRowClass(cols)}>
                      <span className={`flex items-center gap-2 ${swimLeadCellClass}`}>
                        <span className="truncate">{athletePreferredName(athlete)}</span>
                        {isMe ? <span className={youPillClass}>You</span> : null}
                      </span>
                      <SwimCells swim={swim} rankYear={rankYear} />
                    </QualifierSwimRow>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
