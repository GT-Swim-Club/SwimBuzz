import { prisma } from "@/lib/prisma"
import { notFound, redirect } from "next/navigation"
import Link from "next/link"
import BackLink from "@/components/ui/BackLink"
import StaffBadge from "@/components/ui/StaffBadge"
import { getSession } from "@/lib/auth/session"

import ActionIcon from "@/components/ui/ActionIcon"
import HoverDetail from "@/components/ui/HoverDetail"
import type { AthleteSwim } from "@/lib/athlete/swim-history"
import { meetDayRange } from "@/lib/swim/swim-dedup"
import AthleteActions from "./AthleteActions"
import AthleteSwimsWorkspace from "./AthleteSwimsWorkspace"
import AthleteHeaderIcons from "./AthleteHeaderIcons"
import { clearanceSummary, clearanceSummarySelect } from "@/lib/athlete/athlete-clearance"
import { ICON_BUTTON, SwimCloudProfileLinks } from "./AthleteIconButton"
import { isStaffUi } from "@/lib/athlete/athlete-view-server"
import {
  athleteSeasonInView,
  currentSeason,
  DEFAULT_TIME_ZONE,
  effectiveYearBySeason,
  formatAcademicYear,
  formatSeasonLabel,
  zonedDayKey,
} from "@swimbuzz/shared"
import { athletePath, isCuid } from "@/lib/slug"
import StatsHighlights from "@/components/ui/StatsHighlights"
import { computeAthleteHighlights } from "@/lib/athlete/athlete-stats"
import { loadRelaySplits } from "@/lib/meet/relay-splits"
import { athletePageMetadata } from "@/lib/page-title"
import { isPlaceholderEmail } from "@/lib/auth/gatech-email"
import { athleteAge } from "@/lib/utils"
import { genderLabel } from "../roster-athlete"

/** Season highlights card above the personal bests — hidden for now, coming back later. */
const SHOW_SEASON_HIGHLIGHTS: boolean = false

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id: param } = await params
  return athletePageMetadata(param)
}

export default async function AthletePage({ params }: { params: Promise<{ id: string }> }) {
    const { id: param } = await params
    const session = await getSession()
    if (!session) redirect("/signin")

    const athlete = await prisma.athlete.findFirst({
        where: isCuid(param) ? { OR: [{ id: param }, { slug: param }] } : { slug: param },
        include: {
          user: { select: { name: true, email: true, image: true, staffTitle: true } },
          clearance: { select: clearanceSummarySelect },
          swims: {
            orderBy: { date: "desc" },
            include: {
              meetRef: {
                select: {
                  slug: true,
                  season: true,
                  name: true,
                  startsAt: true,
                  endsAt: true,
                  timeZone: true,
                  iconUrl: true,
                  unofficial: true,
                },
              },
            }}}})

    if (!athlete) notFound()
    if (athlete.slug && param !== athlete.slug) redirect(athletePath(athlete.slug))

  const isCoach = await isStaffUi(session.user.role)
  const isOwnProfile = athlete.userId === session.user.id

  const swims: AthleteSwim[] = athlete.swims.map((swim) => ({
    id: swim.id,
    event: swim.event,
    course: swim.course,
    timeMs: swim.timeMs,
    tags: swim.tags ?? "",
    // The linked meet's current name — the swim's own copy is frozen at import and goes stale on rename.
    meet: swim.meetRef?.name ?? swim.meet ?? "",
    meetId: swim.meetRef ? swim.meetId : null,
    meetSlug: swim.meetRef?.slug ?? null,
    meetIconUrl: swim.meetRef?.iconUrl ?? null,
    meetDays: swim.meetRef ? meetDayRange(swim.meetRef) : null,
    date: swim.date.toISOString(),
    source: swim.source,
    unofficial: swim.meetRef?.unofficial ?? false}))

  const relaySplits: AthleteSwim[] = (await loadRelaySplits({ athleteIds: [athlete.id] })).map((split) => ({
    id: `relay-split:${split.id}`,
    event: split.event,
    course: split.course,
    timeMs: split.timeMs,
    tags: "",
    meet: split.meetName,
    meetId: split.meet?.id ?? null,
    meetSlug: split.meet?.slug ?? null,
    meetIconUrl: split.meet?.iconUrl ?? null,
    meetDays: split.meet ? meetDayRange(split.meet) : null,
    date: split.date.toISOString(),
    source: split.source,
    unofficial: split.meet?.unofficial ?? false,
    relaySplit: { relayEvent: split.relayEvent, leg: split.leg }}))

  const athleteHighlights = SHOW_SEASON_HIGHLIGHTS && computeAthleteHighlights(
    athlete.swims.map((swim) => ({
      id: swim.id,
      event: swim.event,
      course: swim.course,
      timeMs: swim.timeMs,
      place: swim.place,
      date: swim.date,
      meetId: swim.meetId ?? null,
      meetRef: swim.meetRef
        ? {
            slug: swim.meetRef.slug,
            season: swim.meetRef.season,
            name: swim.meetRef.name}
        : null})),
    athlete.seasons
  )

  const rosterHref = "/athletes?gender=all"
  // Other athletes' emails stay private; staff (outside Athlete view) and the athlete themselves see it.
  // The year for the running season, else their newest; a past season's year names the season.
  const yearBySeason = effectiveYearBySeason(athlete)
  const yearSeason = athleteSeasonInView(athlete.seasons)
  const year = yearSeason ? yearBySeason[yearSeason] : null
  const yearLabel =
    year &&
    `${formatAcademicYear(year)}${yearSeason !== currentSeason() ? ` (${formatSeasonLabel(yearSeason!)})` : ""}`
  // An athlete added without an email has a placeholder, which isn't shown.
  const email = athlete.user?.email && !isPlaceholderEmail(athlete.user.email) ? athlete.user.email : ""
  // Year · age · gender, as the roster list shows them. Age comes from the date of birth, which only
  // staff and the athlete themself may see.
  const age = isCoach || isOwnProfile ? athleteAge(athlete.dob) : null
  const meta = [yearLabel, age != null ? String(age) : null, genderLabel(athlete.gender)].filter(Boolean)
  const hasMeta = meta.length > 0
  const hasActions = isCoach || athlete.swimCloudIds.length > 0 || isOwnProfile
  const hasStatus = !!athlete.user?.staffTitle || isCoach || isOwnProfile

  return (
    <main className="flex flex-col gap-6">
      <div>
        <BackLink
          fallbackHref={rosterHref}
          fallbackLabel="Roster"
          className="text-sm font-medium text-foreground-tertiary transition-colors hover:text-foreground"
        />
        {/* On phones the avatar, name and status icons wrap as one row, icons that don't fit dropping to
            the next line (starting under the avatar). Below it, year · age · gender and the action buttons
            share a line. The name is
            capped beside the avatar so it never wraps away from it. From sm up it's a grid: the avatar
            stands beside the name and that line, with the actions at the right. Each piece is rendered
            once and only moves. */}
        <div
          className={
            "mt-1 flex flex-wrap items-center gap-y-2 sm:grid sm:gap-x-5 sm:gap-y-0 " +
            (hasActions ? "sm:grid-cols-[auto_minmax(0,1fr)_auto]" : "sm:grid-cols-[auto_minmax(0,1fr)]")
          }
        >
          <div
            className={
              "flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-primary/10 font-medium text-accent max-sm:mr-4 sm:col-start-1 sm:row-start-1 sm:size-20 " +
              (hasMeta ? "sm:row-span-2" : "")
            }
          >
            {athlete.user?.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={athlete.user.image}
                alt=""
                className="h-full w-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span aria-hidden className="text-2xl sm:text-3xl">
                {athlete.firstName[0]}
                {athlete.lastName[0]}
              </span>
            )}
          </div>
          {/* From sm the name and its status icons share one block, the icons running inline after the
              last word; on phones the block dissolves (contents) so the name and icons join the wrapping row. */}
          <div
            className={
              "max-sm:contents sm:col-start-2 sm:row-start-1 sm:min-w-0 sm:text-[32px] sm:leading-[1.2] " +
              (hasMeta ? "sm:self-end" : "")
            }
          >
            {/* Capped at the row less the avatar (56px + 16px) and its own 6px end margin, so a long name
                wraps beside the avatar. The margin is the icons' gap after the name: they pull back 4px so
                that, wrapped to their own line, they sit flush under the avatar. */}
            <h1 className="min-w-0 text-[30px] font-semibold leading-[1.2] tracking-[-0.01em] text-foreground max-sm:mr-1.5 max-sm:max-w-[calc(100%-4.875rem)] sm:inline sm:text-[32px]">
              {athlete.firstName} {athlete.lastName}
              {athlete.preferredName && (
                <span className="font-normal text-foreground-secondary">
                  {" "}({athlete.preferredName})
                </span>
              )}
            </h1>
            {/* Staff badge, then physical / concussion test / SwimCloud times status (staff, or your own). */}
            {hasStatus && (
              <span className="-ml-1 inline-flex items-center -space-x-1 align-middle sm:ml-0.5">
                {athlete.user?.staffTitle && <StaffBadge title={athlete.user.staffTitle} size="lg" />}
                {(isCoach || isOwnProfile) && (
                  <AthleteHeaderIcons
                    editable={isCoach}
                    athlete={{
                      id: athlete.id,
                      firstName: athlete.firstName,
                      lastName: athlete.lastName,
                      preferredName: athlete.preferredName,
                    }}
                    clearance={clearanceSummary(athlete.clearance)}
                    swimCloudIds={athlete.swimCloudIds}
                    timesSyncedAt={athlete.timesSyncedAt?.toISOString() ?? null}
                  />
                )}
              </span>
            )}
          </div>
          {/* Dissolves (contents) into the grid from sm. */}
          <div className={"flex items-center gap-3 sm:contents " + (hasMeta ? "max-sm:basis-full" : "max-sm:ml-auto")}>
            {hasMeta && (
              // "2nd Year · 19 · Men"; on phones it takes the space left of the actions.
              <p className="min-w-0 truncate text-sm text-foreground-secondary max-sm:flex-1 sm:col-start-2 sm:row-start-2 sm:mt-1 sm:self-start sm:text-base sm:leading-[22px]">
                {meta.join(" · ")}
              </p>
            )}
            {hasActions && (
              <div
                className={
                  "max-sm:ml-auto sm:col-start-3 sm:row-start-1 sm:justify-self-end " +
                  (hasMeta ? "sm:row-span-2" : "sm:row-span-1")
                }
              >
                {isCoach ? (
                  <AthleteActions
                    athleteId={athlete.id}
                    firstName={athlete.firstName}
                    lastName={athlete.lastName}
                    email={email}
                    swimCloudIds={athlete.swimCloudIds}
                    preferredName={athlete.preferredName}
                    gender={athlete.gender}
                    gtid={athlete.gtid}
                    ccsId={athlete.ccsId}
                    dob={athlete.dob ? zonedDayKey(athlete.dob, DEFAULT_TIME_ZONE) : null}
                    seasons={athlete.seasons}
                    yearBySeason={yearBySeason}
                  />
                ) : (
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <SwimCloudProfileLinks swimCloudIds={athlete.swimCloudIds} />
                    {isOwnProfile && (
                      <Link
                        href="/settings"
                        aria-label="Edit profile"
                        className={`${ICON_BUTTON} h-9 w-9`}
                      >
                        <ActionIcon kind="edit" className="h-5 w-5" />
                        <HoverDetail label="Edit profile" />
                      </Link>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <AthleteSwimsWorkspace
        swims={swims}
        relaySplits={relaySplits}
        isCoach={isCoach}
        isOwnProfile={isOwnProfile}
        athleteId={athlete.id}
        dob={athlete.dob ? zonedDayKey(athlete.dob, DEFAULT_TIME_ZONE) : null}
        swimCloudIds={athlete.swimCloudIds}
        timesSyncedAt={athlete.timesSyncedAt?.toISOString() ?? null}
        highlights={
          athleteHighlights && (
            <StatsHighlights
              key="highlights"
              title={`${formatSeasonLabel(athleteHighlights.season)} highlights`}
              counters={athleteHighlights.counters}
            />
          )
        }
      />
    </main>
  )
}
