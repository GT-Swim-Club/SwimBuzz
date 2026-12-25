import { Suspense } from "react"
import { MeetUnofficialProvider, IntrasquadBadge } from "@/components/meet/MeetUnofficialContext"
import FitHeading from "@/components/ui/FitHeading"
import { prisma } from "@/lib/prisma"
import { notFound, redirect } from "next/navigation"
import BackLink from "@/components/ui/BackLink"
import PageLabelRegistrar from "@/components/nav/PageLabelRegistrar"
import { RelativeDateRangeTime } from "@/components/ui/RelativeDate"
import MeetActions from "./MeetActions"
import MeetPageBackground from "./MeetPageBackground"
import { loadMeetRelaySplitSwims, type RelayLegSwim } from "@/lib/meet/relay-splits"
import MeetSheetSummarySection from "./MeetSheetSummarySection"
import ScrollToHash from "./ScrollToHash"
import type { MeetFormState } from "../MeetFields"
import { MeetListThumb } from "../MeetListMeta"
import { isEventOrder } from "@/lib/meet/meet-event-order"
import {
  isSheetSummary,
  meetHasImportedResults,
  mergeMeetResultEntries,
  swimsToMeetResults,
  isResultStatusesSummary,
  collectMeetRosterAthleteIds } from "@/lib/meet/meet-sheet-summary"
import { isRelayLeadoffSwimTag, isRelayResultsSummary } from "@/lib/meet/relay-results"
import { buildRelayLineups } from "@/lib/meet/relay-lineups"
import { deleteEndedMeetRelayDrafts } from "@/lib/meet/relay-drafts-expiry"
import {
  normalizeFinalsHeatSheetUrls,
  normalizeHeatSheetUrls,
} from "@/lib/meet/meet-files"
import { isStaffUi, resolveViewerAthleteId } from "@/lib/athlete/athlete-view-server"
import { Gender } from "@prisma/client"
import InfoIcon, { type InfoKind } from "@/components/ui/InfoIcon"
import { type TravelInfoKind } from "@/components/ui/TravelInfoIcon"
import { type TravelInfoItem } from "./TravelInfoButtons"
import MeetCountdown from "@/components/meet/MeetCountdown"
import MeetHighlightsCarousel from "@/components/meet/MeetHighlightsCarousel"
import MeetLedgerLayout from "./MeetLedgerLayout"
import RosterSummaryPlaceholder from "./RosterSummaryPlaceholder"
import {
  MeetCompetitionCard,
  MeetPhotosCard,
  MeetSignupCard,
  MeetTravelCard,
  type CompetitionLink,
} from "./MeetLedgerCards"
import {
  resolveSignupEventOptions,
  resolveEditableSignupSheetKeys,
} from "@/lib/meet/meet-signup"
import { isSignupRelayPreferences } from "@/lib/meet/meet-signup-import"
import { isMeetFinalRoster } from "@/lib/meet/meet-roster-import"
import { athletePath, isCuid, meetPath } from "@/lib/slug"
import { getSession } from "@/lib/auth/session"
import { loadMeetHighlights } from "@/lib/meet/meet-highlights-load"
import { scoreMeetSwims, scoreRelayResults } from "@/lib/meet/meet-scoring"
import { toDateInput, toTimeInput } from "@/lib/date-input"
import {
  athleteRosterNameLastFirst,
  coerceScoringTable,
  formatScoringValues,
  meetFileName,
  HEAT_LANE_LOCKS_AFTER_MEET,
  meetHasEnded as meetHasEndedInZone,
  meetHeaderDetails,
  athleteTeamSides,
  utcDayKey,
  COURSE_LABELS,
  type CourseCode,
} from "@swimbuzz/shared"
import LoadingComponent from "./loading"
import { loadSignupStatus } from "@/lib/intrasquad/signup"
import { timingIsOn } from "@/lib/intrasquad/watches"
import LiveResultsRefresh from "./LiveResultsRefresh"
import { LedgerCard, LedgerRow } from "@/components/meet/Ledger"
import { parseSummaryView, searchParamsString } from "@/lib/meet/roster-summary-view"
import { meetPageMetadata } from "@/lib/page-title"
import { isNationalsMeet } from "@/lib/qualifiers/nationals-meet"

type SearchParams = Record<string, string | string[] | undefined>

const RESOURCE_KEYS = [
  "packetUrl",
  "entriesSheetUrl",
  "psychSheetUrl",
  "swimphoneUrl",
  "resultsUrl",
  "liveStreamUrl",
] as const

const TRAVEL_LINKS: { key: "rideSignUpsUrl" | "roomsUrl"; label: string; icon: TravelInfoKind }[] = [
  { key: "rideSignUpsUrl", label: "Ride Sign-Ups", icon: "rideSignUps" },
  { key: "roomsUrl", label: "Rooms", icon: "rooms" },
]

const TRAVEL_TEXT_SECTIONS: {
  key: "hotel" | "packingList" | "itinerary"
  label: string
  icon: TravelInfoKind
}[] = [
  { key: "hotel", label: "Hotel", icon: "hotel" },
  { key: "packingList", label: "Packing List", icon: "packingList" },
  { key: "itinerary", label: "Itinerary", icon: "itinerary" },
]

/**
 * An intrasquad's name with its pill set inline after the last word, as part of the text:
 * it wraps with the name, and stays with the last word so it never sits on a line by itself.
 */
function IntrasquadName({ name }: { name: string }) {
  const cut = name.trimEnd().lastIndexOf(" ")
  const lead = cut >= 0 ? name.slice(0, cut + 1) : ""
  const lastWord = name.slice(lead.length).trimEnd()
  return (
    <>
      {lead}
      <span className="whitespace-nowrap">
        {lastWord}{" "}
        <IntrasquadBadge className="relative -top-[0.15em] align-middle" />
      </span>
    </>
  )
}

async function MeetPageContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<SearchParams>
}) {
  const [{ id: param }, query] = await Promise.all([params, searchParams])
  const session = await getSession()
  if (!session) redirect("/signin")

  const [isCoach, meet, viewerAthleteId] = await Promise.all([
    isStaffUi(session.user.role),
    prisma.meet.findFirst({
    where: isCuid(param) ? { OR: [{ id: param }, { slug: param }] } : { slug: param },
    include: {
      intrasquad: { include: { events: { select: { postedAt: true } } } },
      swims: {
        include: { athlete: { select: { id: true, firstName: true, lastName: true, gender: true } } }}}}),
    resolveViewerAthleteId(session.user.id),
  ])

  if (!meet) notFound()
  // Keep the query: it carries the roster summary's view and filters.
  if (meet.slug && param !== meet.slug) redirect(`${meetPath(meet.slug)}${searchParamsString(query)}`)
  const summaryView = parseSummaryView(query)

  const meetPublicPath = meetPath(meet.slug ?? meet.id)
  const meetStartsAt = meet.startsAt ?? meet.createdAt

  // Finals and timed-finals swims the results gave no points score from the meet's scoring table.
  const scoredSwims = scoreMeetSwims(meet.swims, meet.scoringTable)
  const results = mergeMeetResultEntries(
    swimsToMeetResults(
      scoredSwims.map((s) => ({
        id: s.id,
        source: s.source,
        athleteId: s.athlete.id,
        athleteName: `${s.athlete.lastName}, ${s.athlete.firstName}`,
        event: s.event,
        timeMs: s.timeMs,
        tags: s.tags,
        place: s.place,
        points: s.points,
        course: s.course,
        date: utcDayKey(s.date)}))
    ),
    isResultStatusesSummary(meet.resultStatusesSummary)
      ? meet.resultStatusesSummary.entries
      : []
  )

  // Only staff see the edit form and its Nationals switch.
  const nationals = isCoach ? await isNationalsMeet(meet.id, meet.season) : false
  const initial: MeetFormState = {
    name: meet.name,
    location: meet.location ?? "",
    startDate: toDateInput(meet.startsAt, meet.timeZone),
    startTime: meet.hasStartTime ? toTimeInput(meet.startsAt, meet.timeZone) : "",
    timeZone: meet.timeZone,
    endDate: toDateInput(meet.endsAt, meet.timeZone),
    course: meet.course,
    season: meet.season,
    school: meet.school ?? "",
    unofficial: meet.unofficial,
    scoreByGender: meet.scoreByGender,
    nationals,
    intrasquad: meet.intrasquad
      ? {
          lanes: meet.intrasquad.lanes,
          watches: meet.intrasquad.watches,
          splits: meet.intrasquad.splits,
          phoneTiming: meet.intrasquad.phoneTiming,
          teamOne: meet.intrasquad.teamOne,
          teamTwo: meet.intrasquad.teamTwo,
        }
      : null,
    iconUrl: meet.iconUrl ?? "",
    bannerUrl: meet.bannerUrl ?? "",
    packetUrl: meet.packetUrl ?? "",
    psychSheetUrl: meet.psychSheetUrl ?? "",
    heatSheetUrl: meet.heatSheetUrl ?? "",
    resultsUrl: meet.resultsUrl ?? "",
    scoringIndividual: formatScoringValues(coerceScoringTable(meet.scoringTable)?.individual),
    scoringRelay: formatScoringValues(coerceScoringTable(meet.scoringTable)?.relay)}

  let initialPhotos: { url: string; name: string }[] = []
  let initialPreviews: string[] = []
  if (meet.photos) {
    if (Array.isArray(meet.photos)) {
      initialPhotos = meet.photos as { url: string; name: string }[]
    } else if (typeof meet.photos === "object") {
      const obj = meet.photos as { links?: { url: string; name: string }[]; previews?: string[] }
      initialPhotos = obj.links || []
      initialPreviews = obj.previews || []
    }
  }

  const today = new Date().toISOString().slice(0, 10)
  const meetStartDate = toDateInput(meet.startsAt, meet.timeZone)
  const isBeforeOrToday = meetStartDate <= today
  const isUpcomingMeet = toDateInput(meet.endsAt ?? meet.startsAt, meet.timeZone) >= today
  const courseLabel = COURSE_LABELS[meet.course as CourseCode] ?? meet.course

  const storedHeatSheetLinks = normalizeHeatSheetUrls(meet.heatSheetUrls)
  const heatSheetLinks =
    storedHeatSheetLinks ?? (meet.heatSheetUrl ? [{ url: meet.heatSheetUrl }] : [])
  const finalsHeatSheetLinks = normalizeFinalsHeatSheetUrls(meet.finalsHeatSheetUrls) ?? []
  const fileName = (label: string) => meetFileName(label, meet.name)
  const eventOrder = isEventOrder(meet.eventOrder) ? meet.eventOrder : null
  const hasResources =
    RESOURCE_KEYS.some((key) => meet[key]) ||
    eventOrder !== null ||
    heatSheetLinks.length > 0 ||
    finalsHeatSheetLinks.length > 0
  const resourceInitial = {
    teamCode: meet.teamCode ?? "GTSC",
    packetUrl: meet.packetUrl ?? "",
    entriesSheetUrl: meet.entriesSheetUrl ?? "",
    psychSheetUrl: meet.psychSheetUrl ?? "",
    heatSheetUrls: heatSheetLinks,
    finalsHeatSheetUrls: finalsHeatSheetLinks,
    liveStreamUrl: meet.liveStreamUrl ?? "",
    swimphoneUrl: meet.swimphoneUrl ?? "",
    resultsUrl: meet.resultsUrl ?? "",
    scoringIndividual: formatScoringValues(coerceScoringTable(meet.scoringTable)?.individual),
    scoringRelay: formatScoringValues(coerceScoringTable(meet.scoringTable)?.relay)}
const isHtmlEmpty = (html: string | null | undefined) =>
  !html || html.replace(/<[^>]*>?/gm, "").trim() === ""

const travelLinks = TRAVEL_LINKS.filter((l) => meet[l.key])
const travelTexts = TRAVEL_TEXT_SECTIONS.filter((s) => !isHtmlEmpty(meet[s.key]))
  const travelItems: TravelInfoItem[] = [
    ...travelLinks.map((l) => ({
      type: "link" as const,
      label: l.label,
      icon: l.icon,
      href: meet[l.key] as string,
      downloadName: fileName(l.label)})),
    ...travelTexts.map((s) => ({
      type: "text" as const,
      label: s.label,
      icon: s.icon,
      content: meet[s.key] as string})),
  ]
  const hasTravel = travelItems.length > 0
  const psychSummary = isSheetSummary(meet.psychSheetSummary)
    ? meet.psychSheetSummary
    : null
  const heatSummary = isSheetSummary(meet.heatSheetSummary)
    ? meet.heatSheetSummary
    : null
  const finalsHeatSummary = isSheetSummary(meet.finalsHeatSheetSummary)
    ? meet.finalsHeatSheetSummary
    : null
  const entriesSummary = isSheetSummary(meet.entriesSheetSummary)
    ? meet.entriesSheetSummary
    : null
  const relayResults = scoreRelayResults(
    isRelayResultsSummary(meet.relayResultsSummary) ? meet.relayResultsSummary.entries : null,
    meet.scoringTable
  )
  const hasImportedResults = meetHasImportedResults({
    individualResults: results,
    relayResults})

  const now = new Date()
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  yesterday.setHours(0, 0, 0, 0)

  const lastActiveDate = new Date(meet.endsAt ?? meetStartsAt)
  lastActiveDate.setHours(0, 0, 0, 0)

  const meetHasEnded = lastActiveDate <= yesterday
  const intrasquad = meet.intrasquad
  // An intrasquad takes its sign-ups here, so there's no sheet to import.
  const showSignupCard = !meetHasEnded && isCoach && !intrasquad

  // Everything below needs only the meet, so its queries run together rather than one by one.
  const seasonRosterQuery = prisma.athlete.findMany({
    where: { seasons: { has: meet.season } },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    select: {
      id: true,
      slug: true,
      firstName: true,
      lastName: true,
      preferredName: true,
      gender: true,
      swimCloudIds: true,
      timesSyncedAt: true,
      user: { select: { image: true, staffTitle: true } }
    }})
  const athleteHrefs = seasonRosterQuery.then(
    (roster) => new Map(roster.map((a) => [a.id, athletePath(a.slug ?? a.id)]))
  )
  // The highlights can return before awaiting this; a roster failure still fails the page below.
  athleteHrefs.catch(() => {})
  const [, seasonRoster, relaySplitSwims, meetHighlights] = await Promise.all([
    deleteEndedMeetRelayDrafts(meet, meetHasEnded),
    seasonRosterQuery,
    loadMeetRelaySplitSwims(meet.id),
    loadMeetHighlights({
      meet: { ...meet, swims: scoredSwims },
      results,
      relayResults,
      hasImportedResults,
      athleteHrefById: athleteHrefs,
    }),
  ])
  const signup = await loadSignupStatus(meet, session.user.id)
  const relayLineupCount = buildRelayLineups(meet, seasonRoster).length
  // Relay leadoff and split swims have no rows of their own: they anchor on their relay's row.
  const relayLegSwims: RelayLegSwim[] = [
    ...meet.swims
      .filter((s) => isRelayLeadoffSwimTag(s.tags))
      .map((s) => ({ id: s.id, athleteId: s.athleteId, tags: s.tags })),
    ...relaySplitSwims,
  ]
  const rosterAthletes = seasonRoster.map((a) => ({
    id: a.id,
    slug: a.slug ?? a.id,
    name: athleteRosterNameLastFirst(a),
    gender: a.gender === Gender.F ? ("F" as const) : ("M" as const),
    image: a.user.image,
    missingSwimCloud: isCoach && a.swimCloudIds.length === 0,
    timesNeverImported: isCoach && a.swimCloudIds.length > 0 && !a.timesSyncedAt}))

  const meetRosterAthleteIds = new Set(
    collectMeetRosterAthleteIds({
      psychSheetSummary: meet.psychSheetSummary,
      heatSheetSummary: meet.heatSheetSummary,
      finalsHeatSheetSummary: meet.finalsHeatSheetSummary,
      entriesSheetSummary: meet.entriesSheetSummary,
      relayResultsSummary: meet.relayResultsSummary,
      resultStatusesSummary: meet.resultStatusesSummary,
      swimAthleteIds: meet.swims.map((s) => s.athlete.id)})
  )
  const meetRosterAthletes = rosterAthletes.filter((a) => meetRosterAthleteIds.has(a.id))

  const signupEventOptions = resolveSignupEventOptions(meet.eventOrder)
  const individualEventOptions = signupEventOptions
    .filter((o) => !o.isRelay)
    .map((o) => o.event)
  const editableSeedKeys = resolveEditableSignupSheetKeys(
    entriesSummary,
    psychSummary,
    heatSummary
  )

  const header = (
    <>
      <PageLabelRegistrar label={meet.name} />
      <ScrollToHash />
      <div className="min-w-0">
          <BackLink
            fallbackHref="/meets"
            fallbackLabel="Meets"
            className="text-sm font-medium text-foreground-tertiary hover:text-foreground"
          />
          {/* The icon sits beside the name only on phones, with the date and location running the
              full width underneath; from sm up it stands beside the whole block. A grid, so the
              details can sit under the icon on phones and beside it from sm without a duplicate. */}
          <div
            className={
              "mt-1 grid items-center gap-x-4 sm:gap-x-5 " +
              (meet.iconUrl ? "grid-cols-[auto_minmax(0,1fr)]" : "grid-cols-[minmax(0,1fr)]")
            }
          >
            {meet.iconUrl && (
              <div className="sm:row-span-2">
                <MeetListThumb iconUrl={meet.iconUrl} bannerUrl={null} sizeClassName="size-14 sm:size-20" label={`${meet.name} icon`} />
              </div>
            )}
            <div className="min-w-0 sm:self-end">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <FitHeading className="min-w-0 max-w-full text-4xl font-semibold text-foreground sm:text-5xl">
                    {meet.unofficial ? <IntrasquadName name={meet.name} /> : meet.name}
                  </FitHeading>
                </div>
                {isCoach && (
                  <MeetActions
                    meetId={meet.id}
                    meetSlug={meet.slug}
                    initial={initial}
                    meetName={meet.name}
                    hasSwims={meet.swims.length > 0 || (relayResults?.length ?? 0) > 0}
                  />
                )}
              </div>
            </div>
            <div
              className={
                "mt-1.5 flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1 self-start text-lg text-foreground-secondary sm:text-xl " +
                (meet.iconUrl ? "col-span-2 sm:col-span-1 sm:col-start-2" : "")
              }
            >
                <span className="flex items-center gap-1.5">
                  <InfoIcon kind="calendar" className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
                  <RelativeDateRangeTime
                    startsAt={meetStartsAt}
                    endsAt={meet.endsAt}
                    timeZone={meet.timeZone}
                    hasStartTime={meet.hasStartTime}
                  />
                </span>
                {meet.location || meet.school ? (
                  <span className="flex flex-wrap items-start gap-x-2 gap-y-1">
                    {meet.location && (
                      // Top-aligned, the icon centered in a one-line-tall box: a location that wraps
                      // keeps its pin beside the first line rather than between the two.
                      <span className="flex items-start gap-1.5">
                        <span className="flex h-[1lh] shrink-0 items-center">
                          <InfoIcon kind="location" className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
                        </span>
                        <span className="min-w-0">{meet.location}</span>
                      </span>
                    )}
                    {meet.location && meet.school && <span>·</span>}
                    {meet.school && <span>{meet.school}</span>}
                  </span>
                ) : null}
            </div>
          </div>
        </div>
    </>
  )

  const summarySection = (
    <MeetSheetSummarySection
      psychSummary={psychSummary}
      heatSummary={heatSummary}
      finalsHeatSummary={finalsHeatSummary}
      entriesSummary={entriesSummary}
      results={results}
      relayResults={relayResults}
      relayLegSwims={relayLegSwims}
      heatLaneOverrides={meet.heatLaneOverrides}
      heatLaneEditable={!(HEAT_LANE_LOCKS_AFTER_MEET && meetHasEndedInZone(meet))}
      meetId={meet.id}
      meetName={meet.name}
      athletes={rosterAthletes}
      rosterAthletes={meetRosterAthletes}
      canEdit={isCoach}
      viewerAthleteId={viewerAthleteId}
      individualEventOptions={individualEventOptions}
      editableSeedKeys={editableSeedKeys}
      eventNumberOptions={signupEventOptions}
      eventOrder={eventOrder}
      scoreByGender={meet.scoreByGender}
      details={meetHeaderDetails(meet)}
      iconUrl={meet.iconUrl}
      defaultCourse={meet.course}
      defaultDate={toDateInput(meet.startsAt, meet.timeZone)}
      initialView={summaryView.state}
      viewFromUrl={summaryView.fromUrl}
      athleteTeams={athleteTeamSides(meet.resultTeams)}
    />
  )

  const hasRosterSummaryContent =
    [psychSummary, heatSummary, finalsHeatSummary, entriesSummary].some(
      (summary) => (summary?.entries.length ?? 0) > 0
    ) ||
    results.length > 0 ||
    (relayResults?.length ?? 0) > 0

  const heatLinkLabel = (
    link: { name?: string | null },
    index: number,
    count: number,
    base: string
  ) => link.name?.trim() || (count > 1 ? `${base} ${index + 1}` : base)
  const linksBeforeOrder: CompetitionLink[] = meet.packetUrl
    ? [{ key: "packet", label: "Meet Packet", url: meet.packetUrl, icon: "file", forcePdf: true, downloadName: fileName("Meet Packet") }]
    : []
  const postedEvents = intrasquad?.events.filter((e) => e.postedAt).length ?? 0
  const intrasquadPdf = (kind: string, label: string, icon: CompetitionLink["icon"]): CompetitionLink => ({
    key: `intrasquad-${kind}`,
    label,
    // The time keeps the preview from showing a copy from before the last change.
    url: `/api/meets/${meet.id}/intrasquad/pdf?kind=${kind}&v=${intrasquad?.updatedAt.getTime()}-${postedEvents}`,
    icon,
    forcePdf: true,
    downloadName: fileName(label),
  })
  const linksAfterOrder: CompetitionLink[] = [
    ...(intrasquad?.heatSheetFinalAt
      ? [intrasquadPdf("psych", "Psych Sheet", "chart"), intrasquadPdf("heats", "Heat Sheet", "lanes")]
      : []),
    ...(postedEvents > 0 ? [intrasquadPdf("results", "Results", "trophy")] : []),
    ...(meet.entriesSheetUrl
      ? [{ key: "entries", label: "Entries", url: meet.entriesSheetUrl, icon: "fileList", forcePdf: true, downloadName: fileName("Entries") } as const]
      : []),
    ...(meet.psychSheetUrl
      ? [{ key: "psych", label: "Psych Sheet", url: meet.psychSheetUrl, icon: "chart", forcePdf: true, downloadName: fileName("Psych Sheet") } as const]
      : []),
    ...heatSheetLinks.map((link, index) => ({
      key: `heat-${index}-${link.url}`,
      label: heatLinkLabel(link, index, heatSheetLinks.length, "Heat Sheet"),
      url: link.url,
      icon: "lanes" as const,
      forcePdf: true,
      downloadName: fileName(heatLinkLabel(link, index, heatSheetLinks.length, "Heat Sheet")),
    })),
    ...finalsHeatSheetLinks.map((link, index) => ({
      key: `finals-${index}-${link.url}`,
      label: heatLinkLabel(link, index, finalsHeatSheetLinks.length, "Finals Heat Sheet"),
      url: link.url,
      icon: "lanes" as const,
      forcePdf: true,
      downloadName: fileName(
        heatLinkLabel(link, index, finalsHeatSheetLinks.length, "Finals Heat Sheet")
      ),
    })),
    ...(meet.resultsUrl
      ? [{ key: "results", label: "Results", url: meet.resultsUrl, icon: "trophy", forcePdf: true, downloadName: fileName("Results") } as const]
      : []),
    ...(meet.swimphoneUrl
      ? [{ key: "swimphone", label: "SwimPhone", url: meet.swimphoneUrl, icon: "trophy", external: true } as const]
      : []),
    ...(meet.liveStreamUrl
      ? [{ key: "live", label: "Live Stream", url: meet.liveStreamUrl, icon: "broadcast" } as const]
      : []),
  ]
  // Staff build relays until the meet ends; once any relay exists everyone can view the lineups. An
  // intrasquad's are built where it's run.
  const relaysHref =
    !intrasquad && ((isCoach && !meetHasEnded) || relayLineupCount > 0) ? `${meetPublicPath}/relays` : undefined
  const showPhotos =
    isBeforeOrToday && (initialPhotos.length > 0 || initialPreviews.length > 0 || isCoach)

  const highlightsCard = meetHighlights ? (
    <MeetHighlightsCarousel
      highlights={meetHighlights}
      meetId={meet.id}
      meetName={meet.name}
      details={meetHeaderDetails(meet)}
      iconUrl={meet.iconUrl}
    />
  ) : null
  const countdownCard =
    isUpcomingMeet && meet.hasStartTime ? (
      <MeetCountdown
        startsAt={meetStartsAt}
        timeZone={meet.timeZone}
        upcoming={false}
        variant="ledger"
      />
    ) : null
  const signupCard = showSignupCard ? (
    <MeetSignupCard
      meetId={meet.id}
      canExportEntries={!hasImportedResults}
      importedSignups={
        isSignupRelayPreferences(meet.signupRelayPreferences)
          ? meet.signupRelayPreferences.athletes.length
          : null
      }
      rosterCount={isMeetFinalRoster(meet.finalRoster) ? meet.finalRoster.athleteIds.length : null}
    />
  ) : null
  const canTime = timingIsOn(intrasquad) && !meetHasEnded
  const intrasquadCard =
    intrasquad && (isCoach || signup || canTime) ? (
      <LedgerCard title="Intrasquad">
        {signup ? (
          <LedgerRow
            icon="clipboardCheck"
            label={signup.signedUp ? "Your Sign-Up" : "Sign Up"}
            href={`${meetPublicPath}/signup`}
          />
        ) : null}
        {canTime ? <LedgerRow icon="stopwatch" label="Time a Lane" href={`${meetPublicPath}/time`} /> : null}
        {isCoach ? <LedgerRow icon="swim" label="Run Meet" href={`${meetPublicPath}/run`} /> : null}
      </LedgerCard>
    ) : null
  const resultsLive =
    intrasquad?.heatSheetFinalAt != null && !meetHasEnded && isBeforeOrToday && heatSummary?.resultsInProgress === true
  const renderCompetitionCard = () =>
    hasResources || isCoach || relaysHref ? (
      <MeetCompetitionCard
        isCoach={isCoach}
        meetId={meet.id}
        season={meet.season}
        course={meet.course}
        resourceInitial={resourceInitial}
        linksBeforeOrder={linksBeforeOrder}
        linksAfterOrder={linksAfterOrder}
        eventOrder={eventOrder}
        relaysHref={relaysHref}
      />
    ) : null
  const travelCard =
    hasTravel || isCoach ? (
      <MeetTravelCard
        isCoach={isCoach}
        meetId={meet.id}
        travelInitial={{
          rideSignUpsUrl: meet.rideSignUpsUrl ?? "",
          roomsUrl: meet.roomsUrl ?? "",
          hotel: meet.hotel ?? "",
          packingList: meet.packingList ?? "",
          itinerary: meet.itinerary ?? ""}}
        items={travelItems}
      />
    ) : null
  const photosCard = showPhotos ? (
    <MeetPhotosCard
      isCoach={isCoach}
      meetId={meet.id}
      photos={initialPhotos}
      previews={initialPreviews}
    />
  ) : null

  return (
    <div className="relative">
      {resultsLive ? <LiveResultsRefresh /> : null}
      {meet.bannerUrl && (
        <MeetPageBackground bannerUrl={meet.bannerUrl} />
      )}
      <main className="relative">
        <MeetUnofficialProvider unofficial={meet.unofficial} meetName={meet.name}>
        <div className="relative z-10 flex flex-col gap-8">
          <div className="flex flex-col gap-4">{header}</div>
          {/* The same layout before any sheets exist, with an empty box where the roster summary goes. */}
          <MeetLedgerLayout
              lead={highlightsCard}
              ledger={
                <>
                  {countdownCard}
                  {intrasquadCard}
                  {signupCard}
                  {renderCompetitionCard()}
                  {travelCard}
                  {photosCard}
                </>
              }
            >
              {hasRosterSummaryContent ? summarySection : <RosterSummaryPlaceholder intrasquad={intrasquad != null} />}
            </MeetLedgerLayout>
        </div>
        </MeetUnofficialProvider>
      </main>
    </div>
  )
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id: param } = await params
  return meetPageMetadata(param)
}

export default function MeetPage(props: {
  params: Promise<{ id: string }>
  searchParams: Promise<SearchParams>
}) {
  return (
    <Suspense fallback={<LoadingComponent />}>
      <MeetPageContent {...props} />
    </Suspense>
  )
}
