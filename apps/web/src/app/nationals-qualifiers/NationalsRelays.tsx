import Link from "next/link"
import {
  nationalsRelayMakesCut,
  nationalsRelayMargin,
  nationalsRelaySwimmers,
  nationalsRelayTitle,
  type NationalsRelay,
} from "@swimbuzz/shared"
import { EventBadge } from "@/components/meet/EventBadge"
import { meetPath, meetRelayPath } from "@/lib/slug"
import { galleryCardClass } from "./QualifierGalleryCard"
import {
  eventGroupCols,
  QualifierColumnLabels,
  QualifierEventName,
  QualifierGroupName,
  qualifierListClass,
  qualifierRowCols,
  qualifierSectionClass,
  swimRowClass,
} from "./QualifiersList"

/** The relay's spot on its meet page (its team's row, when known). */
function relayHref(relay: NationalsRelay): string | null {
  const best = relay.best
  if (!best) return null
  const meet = best.meetSlug ?? best.meetId
  return best.relayKey ? meetRelayPath(meet, best.relayKey) : meetPath(meet)
}

/** Under the cut in the success green, over it (or without a cut time) a quieter grey. */
function marginClass(relay: NationalsRelay) {
  return nationalsRelayMakesCut(relay) ? "text-success-text" : "text-foreground-tertiary"
}

const NO_RELAY = "No relay yet"

/** A relay event in the gallery layout: the event and its cut, then the season's fastest relay. */
export function RelayGalleryCard({ relay, splitGender }: { relay: NationalsRelay; splitGender: boolean }) {
  const best = relay.best
  const href = relayHref(relay)
  const margin = nationalsRelayMargin(relay)
  const title = nationalsRelayTitle(relay, splitGender)
  return (
    <div className={`@container ${galleryCardClass} bg-background`}>
      {/* A narrow card (phones) puts the cut under the relay, so its name isn't cut. */}
      <div className="flex min-w-0 flex-col items-start gap-1 @xs:flex-row @xs:items-center @xs:justify-between @xs:gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {relay.eventNumber ? <EventBadge number={relay.eventNumber} /> : null}
          <h3 className="min-w-0 truncate text-[15px] font-semibold leading-5 text-foreground">{title}</h3>
        </div>
        {relay.cut ? (
          <p className="min-w-0 max-w-full truncate text-xs text-foreground-secondary @xs:max-w-[45%] @xs:shrink-0 @xs:text-right" title={relay.cut}>
            {relay.cut}
          </p>
        ) : null}
      </div>
      {best && href ? (
        <Link
          href={href}
          aria-label={`${title}, ${best.time}${margin ? `, margin ${margin}` : ""}, ${nationalsRelaySwimmers(best)}, ${best.meetName}, ${best.date}`}
          className="-mx-1 mt-3 block rounded px-1 py-0.5 transition-colors hover:bg-background-hover"
        >
          <span className="flex justify-between gap-3">
            <span className="min-w-0 truncate text-sm text-foreground-secondary">
              {best.meetName} · {best.date}
            </span>
            <span className="shrink-0 whitespace-nowrap font-mono text-sm font-semibold tabular-nums text-foreground">
              {best.time}
              {margin ? <span className={`ml-1.5 text-xs font-medium ${marginClass(relay)}`}>{margin}</span> : null}
            </span>
          </span>
          <span className="mt-1 line-clamp-2 block text-xs leading-5 text-foreground-tertiary">
            {nationalsRelaySwimmers(best)}
          </span>
        </Link>
      ) : (
        <p className="mt-3 text-sm text-foreground-tertiary">{NO_RELAY}</p>
      )}
    </div>
  )
}

/**
 * A relay event in the list layout, on the event list's columns: its badge, name and cut beside one
 * row — the swimmers, time, margin, an empty rank cell (relays have no place) when `rankYear` shows
 * that column, meet and date.
 */
export function RelayListSection({
  relay,
  splitGender,
  rankYear,
}: {
  relay: NationalsRelay
  splitGender: boolean
  rankYear: number | null
}) {
  const best = relay.best
  const href = relayHref(relay)
  const margin = nationalsRelayMargin(relay)
  const cols = qualifierRowCols(rankYear != null)
  const cells = best ? (
    <>
      <span className="min-w-0 truncate text-[15px] font-medium text-foreground" title={nationalsRelaySwimmers(best)}>
        {nationalsRelaySwimmers(best)}
      </span>
      <span className="whitespace-nowrap text-right font-mono text-[15px] font-semibold tabular-nums text-foreground max-md:col-start-2 max-md:row-start-1">
        {best.time}
        {margin ? <span className={`ml-1.5 text-[13px] font-medium md:hidden ${marginClass(relay)}`}>{margin}</span> : null}
      </span>
      <span className={`whitespace-nowrap text-right font-mono text-[15px] font-medium tabular-nums max-md:hidden ${marginClass(relay)}`}>
        {margin ?? "—"}
      </span>
      {rankYear ? <span className="max-md:hidden" /> : null}
      <span className="min-w-0 truncate text-[15px] text-foreground-secondary max-md:col-start-1 max-md:row-start-2 max-md:text-[13px] md:pl-3 xl:pl-12">
        {best.meetName}
        <span className="md:hidden"> · {best.date}</span>
      </span>
      <span className="min-w-0 truncate text-right text-[15px] text-foreground-secondary max-md:hidden">{best.date}</span>
    </>
  ) : (
    <span className="min-w-0 truncate text-[15px] text-foreground-tertiary">{NO_RELAY}</span>
  )
  return (
    <section className={`${qualifierSectionClass} ${eventGroupCols}`}>
      <QualifierGroupName>
        <QualifierEventName number={relay.eventNumber} title={nationalsRelayTitle(relay, splitGender)} cut={relay.cut} />
      </QualifierGroupName>
      <div className="min-w-0">
        {href ? (
          <Link href={href} className={`${swimRowClass(cols)} hover:bg-background-hover`}>
            {cells}
          </Link>
        ) : (
          <div className={swimRowClass(cols)}>{cells}</div>
        )}
      </div>
    </section>
  )
}

/**
 * The By athlete view's relays, after the athletes: a gold "Relays" heading, then a card per relay
 * event (gallery) or one list of relay sections (list).
 */
export function RelaysBlock({
  relays,
  layout,
  splitGender,
  galleryGridClass,
}: {
  relays: NationalsRelay[]
  layout: "gallery" | "list"
  splitGender: boolean
  galleryGridClass: string
}) {
  if (relays.length === 0) return null
  return (
    <section aria-labelledby="nationals-relays" className="mt-6 flex flex-col gap-3">
      <h2 id="nationals-relays" className="text-xs font-semibold uppercase tracking-wide text-accent">
        Relays
      </h2>
      {layout === "list" ? (
        <div className={qualifierListClass}>
          <QualifierColumnLabels
            groupLabel="Event"
            leadLabel="Swimmers"
            groupCols={eventGroupCols}
            cols={qualifierRowCols(false)}
            rankYear={null}
          />
          <div>
            {relays.map((relay) => (
              <RelayListSection key={relay.key} relay={relay} splitGender={splitGender} rankYear={null} />
            ))}
          </div>
        </div>
      ) : (
        <div className={galleryGridClass}>
          {relays.map((relay) => (
            <RelayGalleryCard key={relay.key} relay={relay} splitGender={splitGender} />
          ))}
        </div>
      )}
    </section>
  )
}
