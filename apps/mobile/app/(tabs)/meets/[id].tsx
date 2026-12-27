import type { ScrollViewInstance } from "react-native"
import { useCallback, useMemo, useRef, useState } from "react"
import { ActivityIndicator, Animated, Linking, Alert, Dimensions, RefreshControl, StyleSheet, Text, View } from "react-native"
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router"
import { useQuery } from "@tanstack/react-query"
import {
  coerceMeetHighlights,
  DEFAULT_TIME_ZONE,
  formatFullDate,
  formatMeetDateRange,
  HEAT_LANE_LOCKS_AFTER_MEET,
  isHtmlEmpty,
  meetHasEnded,
  meetHeaderDetails,
  zonedDayKey,
  type IconName,
} from "@swimbuzz/shared"
import { BottomSheet, ErrorBlock, Screen, SheetPresence, usePalette } from "@swimbuzz/ui"
import { spacing } from "@swimbuzz/tokens"
import { EventOrderSheet, isEventOrder } from "../../../src/components/EventOrderSection"
import { RosterSummarySection, type RosterSummaryEntry, type SummaryRail } from "../../../src/components/RosterSummarySection"
import { FilePreviewModal } from "../../../src/components/FilePreviewModal"
import { MeetHighlightsCarousel } from "../../../src/components/MeetHighlightsCarousel"
import { api } from "../../../src/lib/api"
import { AnimatedScrollView, CollapsingTabHeader, useCollapsingHeader } from "../../../src/components/CollapsingTabHeader"
import { useTabBarScrollPadding } from "../../../src/lib/tab-bar"
import { usePullRefresh } from "../../../src/lib/use-pull-refresh"
import { htmlPreview } from "../../../src/lib/html-preview"
import { FormattedText } from "../../../src/components/FormattedText"
import { INTRASQUAD_SHEETS, type IntrasquadSheet } from "../../../src/lib/intrasquad-pdf"
import { useIntrasquadSheet } from "../../../src/lib/use-intrasquad-sheet"
import { useMeetActions } from "../../../src/lib/item-actions"
import { SoftWash } from "../../../src/components/SoftWash"
import { TextToggle } from "../../../src/components/TextToggle"
import { HeaderMenu } from "../../../src/components/HeaderMenu"
import { Icon } from "../../../src/components/Icon"
import { JumpRail } from "../../../src/components/JumpRail"
import { PageSkeleton } from "../../../src/components/ListSkeletons"
import { MeetBackdrop } from "../../../src/components/MeetBackdrop"
import { MeetIcon } from "../../../src/components/MeetIcon"
import { MetaLine, PageTitle } from "../../../src/components/PageHeader"
import { EmptyPanel, GroupLabel, Panel, PanelRow } from "../../../src/components/Panel"
import { RelativeDateText } from "../../../src/components/RelativeDateText"
import { ZonedTimeText } from "../../../src/components/ZonedTimeText"
import { MeetSettingsSheet } from "../../../src/components/meet/MeetSettingsSheet"
import { MeetTravelSheet } from "../../../src/components/meet/MeetTravelSheet"
import { isExternalUrl } from "../../../src/lib/href"

type ResourceLink = { label: string; url: string }

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null
}

/** A string-to-string map from the API (each athlete's team), dropping anything else. */
function asStringRecord(value: unknown): Record<string, string> {
  const record = asRecord(value)
  if (!record || Array.isArray(value)) return {}
  return Object.fromEntries(
    Object.entries(record).filter((entry): entry is [string, string] => typeof entry[1] === "string")
  )
}

function photoLinksFromMeet(meet: Record<string, unknown>): ResourceLink[] {
  const photos = meet.photos
  const links: ResourceLink[] = []

  if (Array.isArray(photos)) {
    photos.forEach((item, index) => {
      if (typeof item === "string" && isExternalUrl(item)) {
        links.push({ label: `Photo ${index + 1}`, url: item.trim() })
        return
      }
      const row = asRecord(item)
      if (!row) return
      const url = typeof row.url === "string" ? row.url.trim() : ""
      if (!isExternalUrl(url)) return
      const name =
        typeof row.name === "string" && row.name.trim()
          ? row.name.trim()
          : `Photo ${index + 1}`
      links.push({ label: name, url })
    })
    return links
  }

  const obj = asRecord(photos)
  if (!obj) return links

  if (Array.isArray(obj.links)) {
    obj.links.forEach((item, index) => {
      if (typeof item === "string" && isExternalUrl(item)) {
        links.push({ label: `Photo ${index + 1}`, url: item.trim() })
        return
      }
      const row = asRecord(item)
      if (!row) return
      const url = typeof row.url === "string" ? row.url.trim() : ""
      if (!isExternalUrl(url)) return
      const name =
        typeof row.name === "string" && row.name.trim()
          ? row.name.trim()
          : `Photo ${index + 1}`
      links.push({ label: name, url })
    })
  }

  if (links.length === 0 && Array.isArray(obj.previews)) {
    obj.previews.forEach((item, index) => {
      if (typeof item === "string" && isExternalUrl(item)) {
        links.push({ label: `Photo ${index + 1}`, url: item.trim() })
      }
    })
  }

  return links
}

/** A list of heat sheet links, plain URLs or `{ url, name }`, named "Heat Sheet 1" where they have no name. */
function heatSheetLinks(value: unknown, base: string): ResourceLink[] {
  if (!Array.isArray(value)) return []
  const links = value.flatMap((item) => {
    const row = typeof item === "string" ? { url: item } : asRecord(item)
    const url = typeof row?.url === "string" ? row.url.trim() : ""
    const name = row && "name" in row && typeof row.name === "string" ? row.name.trim() : ""
    return isExternalUrl(url) ? [{ url, name }] : []
  })
  return links.map(({ url, name }, index) => ({
    label: name || (links.length > 1 ? `${base} ${index + 1}` : base),
    url,
  }))
}

/** The web's Competition card links, with its names and order: Order of Events goes between the two. */
function competitionLinks(meet: Record<string, unknown>) {
  const single = (label: string, key: string): ResourceLink[] => {
    const url = meet[key]
    return typeof url === "string" && isExternalUrl(url) ? [{ label, url: url.trim() }] : []
  }
  return {
    beforeOrder: single("Meet Packet", "packetUrl"),
    afterOrder: [
      ...single("Entries", "entriesSheetUrl"),
      ...single("Psych Sheet", "psychSheetUrl"),
      ...(Array.isArray(meet.heatSheetUrls)
        ? heatSheetLinks(meet.heatSheetUrls, "Heat Sheet")
        : single("Heat Sheet", "heatSheetUrl")),
      ...heatSheetLinks(meet.finalsHeatSheetUrls, "Finals Heat Sheet"),
      ...single("Results", "resultsUrl"),
      ...single(SWIMPHONE, "swimphoneUrl"),
      ...single("Live Stream", "liveStreamUrl"),
    ],
  }
}

/** Opens in the browser, as on web; the others are shown in the app. */
const SWIMPHONE = "SwimPhone"

function resourceIconName(label: string): IconName {
  const value = label.toLowerCase()
  if (value.includes("packet")) return "packet"
  if (value.includes("psych")) return "psych"
  if (value.includes("entries")) return "entries"
  if (value.includes("result") || value.includes("swimphone")) return "trophy"
  if (value.includes("live")) return "liveStream"
  if (value.includes("heat")) return "heat"
  if (value.includes("photo")) return "photos"
  return "fileText"
}

function travelIconName(label: string): IconName {
  const value = label.toLowerCase()
  if (value.includes("hotel")) return "hotel"
  if (value.includes("packing")) return "packingList"
  if (value.includes("itinerary")) return "itinerary"
  if (value.includes("room")) return "rooms"
  if (value.includes("ride")) return "rideSignUps"
  return "fileText"
}

/** The roster summary's rows. An intrasquad's times are all marked "*22.31" (they're display-only here). */
function rosterEntriesOf(meet: Record<string, unknown> | undefined): Array<Record<string, unknown>> {
  const entries = asRecord(meet?.rosterSummary)?.entries
  if (!Array.isArray(entries)) return []
  if (meet?.unofficial !== true) return entries
  const markTime = (value: unknown) => (typeof value === "string" && /\d/.test(value) ? `*${value}` : value)
  return entries.map((entry) => ({
    ...entry,
    resultTime: markTime(entry.resultTime),
    prelimTime: markTime(entry.prelimTime),
    finalTime: markTime(entry.finalTime),
  }))
}

/** Roughly the floating header's height: where the page rests before it's first scrolled. */
const HEADER_ESTIMATE = 100

/** The page's two halves: the meet itself (competition, travel, photos), and how the team is entered or did. */
type MeetView = "overview" | "team"

const VIEWS = [
  { value: "overview", label: "Overview" },
  { value: "team", label: "Team Summary" },
] as const

type StaffSheet = "travel" | "settings"

/** The date, time and location under the meet's name. */
const META_SIZE = 16

export default function MeetDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const c = usePalette()
  const tabBarPad = useTabBarScrollPadding()
  /** Null until one is picked: the overview, or the team summary when it has nothing in it. */
  const [viewChoice, setViewChoice] = useState<MeetView | null>(null)
  const [overviewFrame, setOverviewFrame] = useState<{ top: number; height: number } | null>(null)
  // The team summary's jump rail, shown while its list (the last thing in that view) is on screen.
  const [jumpRail, setJumpRail] = useState<SummaryRail | null>(null)
  const [summaryInView, setSummaryInView] = useState(false)
  const summaryTop = useRef({ sections: 0, team: 0, summary: Number.POSITIVE_INFINITY })
  /** The same place, for the summary's stuck headers. */
  const [summaryOffset] = useState(() => new Animated.Value(0))
  const lastScroll = useRef({ y: -HEADER_ESTIMATE, height: Dimensions.get("window").height })
  const checkSummaryInView = () => {
    const { y, height } = lastScroll.current
    const { sections, team, summary } = summaryTop.current
    const top = sections + team + summary
    if (Number.isFinite(top)) summaryOffset.setValue(top)
    setSummaryInView(y + height * 0.55 > top)
  }
  const collapse = useCollapsingHeader({
    largeTitle: true,
    onScroll: ({ nativeEvent }) => {
      lastScroll.current = { y: nativeEvent.contentOffset.y, height: nativeEvent.layoutMeasurement.height }
      checkSummaryInView()
      jumpRail?.track(nativeEvent.contentOffset.y)
    },
  })
  const summaryStickyY = useMemo(() => Animated.subtract(collapse.stickyY, summaryOffset), [collapse.stickyY, summaryOffset])
  /** The screen's scroll view, which the roster summary's jump bar scrolls to a section. */
  const scrollRef = useRef<ScrollViewInstance>(null)
  const [deleting, setDeleting] = useState(false)
  const [savingSetting, setSavingSetting] = useState(false)
  const [previewLink, setPreviewLink] = useState<ResourceLink | null>(null)
  const [staffSheet, setStaffSheet] = useState<StaffSheet | null>(null)
  const [eventOrderOpen, setEventOrderOpen] = useState(false)
  /** The travel note being read. */
  const [travelNote, setTravelNote] = useState<{ label: string; html: string } | null>(null)

  const focused = useIsFocused()
  const sheet = useIntrasquadSheet(id ?? "")
  const meetActions = useMeetActions()
  const {
    data: meet,
    isPending,
    error,
    refetch,
  } = useQuery({
    queryKey: ["meet", id] as const,
    queryFn: () => api.getMeet(id as string),
    enabled: Boolean(id),
    // Results come in while timers type.
    refetchInterval: (query) => (focused && query.state.data?.timing === true ? 12_000 : false),
  })
  // Kept while the meet is the same: the summary sets the jump rail whenever its rows change.
  const rosterEntries = useMemo(() => rosterEntriesOf(meet), [meet])
  const athleteTeams = useMemo(() => asStringRecord(meet?.athleteTeams), [meet])
  const athleteImages = useMemo(() => asStringRecord(meet?.athleteImages), [meet])
  const load = useCallback(() => refetch(), [refetch])
  const pull = usePullRefresh(load)
  const pageHeader = <CollapsingTabHeader title={meet?.name ?? ""} header={collapse.header} back={{ fallbackHref: "/meets" }} />

  if (!id || !meet) {
    return (
      <Screen style={{ paddingTop: spacing.xs + collapse.progressViewOffset }}>
        {id && isPending ? (
          <PageSkeleton icon toggle label="Loading meet" />
        ) : (
          <ErrorBlock message={!id ? "Not found" : error instanceof Error ? error.message : "Failed to load meet"} />
        )}
        {pageHeader}
      </Screen>
    )
  }

  const viewer = asRecord(meet.viewer)
  const isStaff = Boolean(viewer?.isStaff)
  const name = String(meet.name ?? "Meet")
  const startsAt = String(meet.startsAt ?? "")
  const endsAt = meet.endsAt ? String(meet.endsAt) : null
  const timeZone = typeof meet.timeZone === "string" && meet.timeZone ? meet.timeZone : DEFAULT_TIME_ZONE
  const location = meet.location ? String(meet.location) : null
  const school = meet.school ? String(meet.school) : null
  const unofficial = meet.unofficial === true
  // Only a single-day meet collapses to "Today": a multi-day range always stays
  // absolute, since a relative label would silently drop the end date.
  const singleDay = !endsAt || zonedDayKey(startsAt, timeZone) === zonedDayKey(endsAt, timeZone)
  const metaStyle = { color: c.textSecondary, fontSize: META_SIZE }
  const iconUrl = typeof meet.iconUrl === "string" && isExternalUrl(meet.iconUrl) ? meet.iconUrl.trim() : null
  const competition = competitionLinks(meet)
  const photos = photoLinksFromMeet(meet)
  const highlights = coerceMeetHighlights(meet.highlights)
  const details = meetHeaderDetails({ location, school, startsAt, endsAt, timeZone, unofficial })
  const eventOrder = isEventOrder(meet.eventOrder) && meet.eventOrder.sessions.length > 0 ? meet.eventOrder : null
  const relayCount = Array.isArray(meet.relayLineups) ? meet.relayLineups.length : 0

  const travelNotes = (
    [
      ["Hotel", meet.hotel],
      ["Packing List", meet.packingList],
      ["Travel Notes", meet.travelNotes],
      ["Itinerary", meet.itinerary],
    ] as Array<[string, unknown]>
  ).flatMap(([label, html]) => (typeof html === "string" && !isHtmlEmpty(html) ? [{ label, html }] : []))
  const travelLinks = (
    [
      ["Ride Sign-Ups", meet.rideSignUpsUrl],
      ["Rooms", meet.roomsUrl],
    ] as Array<[string, unknown]>
  ).flatMap(([label, url]) => (typeof url === "string" && isExternalUrl(url) ? [{ label, url: url.trim() }] : []))

  function confirmDeleteMeet() {
    meetActions.confirmDelete(id, {
      onStart: () => setDeleting(true),
      onDone: () => router.replace("/meets"),
      onError: () => setDeleting(false),
    })
  }

  async function saveSetting(next: { unofficial?: boolean; scoreByGender?: boolean }) {
    if (!id) return
    setSavingSetting(true)
    try {
      await api.updateMeet(id, next)
      await load()
    } catch (err) {
      Alert.alert("Could not update meet", err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setSavingSetting(false)
    }
  }

  const staffHeader = (
    <CollapsingTabHeader
      title={name}
      header={collapse.header}
      back={{ fallbackHref: "/meets" }}
      rightAction={
        <HeaderMenu
          label="Meet options"
          busy={deleting || savingSetting}
          sections={[
            {
              items: [
                {
                  label: "Edit details",
                  symbol: "pencil",
                  onPress: () => router.push({ pathname: "/meets/edit", params: { id: meet.id } }),
                },
                { label: "Edit travel info", symbol: "bed.double", onPress: () => setStaffSheet("travel") },
                { label: "Points by place", symbol: "list.number", onPress: () => setStaffSheet("settings") },
              ],
            },
            {
              items: [
                {
                  label: "Intrasquad",
                  hint: "Take sign-ups and run the meet here",
                  selected: unofficial,
                  disabled: savingSetting,
                  onPress: () => void saveSetting({ unofficial: !unofficial }),
                },
                ...(unofficial
                  ? [
                      {
                        label: "Score mixed events by gender",
                        selected: meet.scoreByGender === true,
                        disabled: savingSetting,
                        onPress: () => void saveSetting({ scoreByGender: meet.scoreByGender !== true }),
                      },
                    ]
                  : []),
              ],
            },
            {
              items: [
                {
                  label: "Move to Trash",
                  symbol: "trash",
                  destructive: true,
                  disabled: deleting,
                  onPress: confirmDeleteMeet,
                },
              ],
            },
          ]}
        />
      }
    />
  )

  const linkRow = (link: ResourceLink) => ({
    label: link.label,
    icon: resourceIconName(link.label),
    count: null as number | null,
    onPress: () => (link.label === SWIMPHONE ? void Linking.openURL(link.url) : setPreviewLink(link)),
  })
  // The web's Competition card, row for row.
  const signup = asRecord(meet?.signup)
  const row = (label: string, icon: IconName, onPress: () => void) => ({ label, icon, count: null as number | null, onPress })
  // And its Intrasquad card.
  const intrasquadRows = [
    ...(signup ? [row(signup.signedUp ? "Your Sign-Up" : "Sign Up", "entries", () => router.push(`/meets/signup/${id}`))] : []),
    ...(meet.timing === true ? [row("Time a Lane", "stopwatch", () => router.push(`/meets/time/${id}`))] : []),
    ...(isStaff && meet.intrasquad ? [row("Run Meet", "waves", () => router.push(`/meets/run/${meet.id}`))] : []),
  ]
  const sheets = (Array.isArray(meet.intrasquadSheets) ? meet.intrasquadSheets : []) as IntrasquadSheet[]
  const competitionRows = [
    ...competition.beforeOrder.map(linkRow),
    ...(eventOrder
      ? [
          {
            label: "Order of Events",
            icon: "eventOrder" as IconName,
            count: null,
            onPress: () => setEventOrderOpen(true),
          },
        ]
      : []),
    ...sheets.map((kind) => ({
      ...row(INTRASQUAD_SHEETS[kind], resourceIconName(INTRASQUAD_SHEETS[kind]), () => sheet.open(kind)),
      busy: sheet.opening === kind,
    })),
    ...competition.afterOrder.map(linkRow),
    // Staff always have it: the relay builder is in there.
    ...(relayCount > 0 || isStaff
      ? [
          {
            label: "Relays",
            icon: "stopwatch" as IconName,
            count: relayCount || null,
            onPress: () => router.push(`/meets/relays/${id}`),
          },
        ]
      : []),
  ]
  const hasInfo =
    intrasquadRows.length > 0 || competitionRows.length > 0 || travelNotes.length > 0 || travelLinks.length > 0 || photos.length > 0
  const view = viewChoice ?? (highlights || hasInfo ? "overview" : "team")

  const rowIcon = (icon: IconName) => <Icon name={icon} size={19} color={c.textSecondary} />

  return (
    <Screen style={{ paddingBottom: 0, paddingTop: 0 }}>
      <MeetBackdrop url={meet.bannerUrl} />
      <AnimatedScrollView
        {...collapse.scrollProps}
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        // As wide as the screen, with the page's side padding inside, so the blur behind a pinned name reaches the edges.
        style={{ marginHorizontal: -spacing.md }}
        contentContainerStyle={{ paddingBottom: tabBarPad, paddingHorizontal: spacing.md, paddingTop: collapse.paddingTop }}
        refreshControl={<RefreshControl {...pull} progressViewOffset={collapse.progressViewOffset} />}
      >
        <View style={styles.titleRow}>
          {iconUrl ? <MeetIcon url={iconUrl} size={60} /> : null}
          <View style={styles.titleCopy}>
            <PageTitle>{name}</PageTitle>
          </View>
        </View>
        <View style={styles.meta}>
          <MetaLine size={META_SIZE} icon="calendar">
            {singleDay ? (
              <RelativeDateText
                value={startsAt}
                kind="event"
                timeZone={timeZone}
                absolute={formatFullDate(startsAt, timeZone)}
                style={metaStyle}
              />
            ) : (
              <Text style={metaStyle}>{formatMeetDateRange(startsAt, endsAt, timeZone)}</Text>
            )}
            {meet.hasStartTime ? (
              <>
                <Text style={metaStyle}> · </Text>
                <ZonedTimeText startsAt={startsAt} timeZone={timeZone} style={metaStyle} />
              </>
            ) : null}
          </MetaLine>
          {location || school ? (
            <MetaLine size={META_SIZE} icon="mapPin">{[location, school].filter(Boolean).join(" · ")}</MetaLine>
          ) : null}
          {unofficial ? (
            <MetaLine size={META_SIZE} icon="waves">
              <Text style={[metaStyle, { color: c.accent, fontWeight: "600" }]}>Intrasquad</Text>
            </MetaLine>
          ) : null}
        </View>

        {error ? (
          <ErrorBlock message={error instanceof Error ? error.message : "Failed to load meet"} />
        ) : null}

        <View
          style={styles.sections}
          onLayout={(e) => {
            summaryTop.current.sections = e.nativeEvent.layout.y
            checkSummaryInView()
          }}
        >
          {/* Starts behind the toggle, so it doesn't cover the details above. */}
          {view === "overview" && overviewFrame ? <SoftWash {...overviewFrame} fadeAbove={overviewFrame.top} /> : null}
          <TextToggle options={VIEWS} value={view} onChange={setViewChoice} />

          {view === "overview" ? (
            <View
              onLayout={({ nativeEvent: { layout } }) => setOverviewFrame({ top: layout.y, height: layout.height })}
              style={styles.view}
            >
              {highlights ? (
                <MeetHighlightsCarousel
                  highlights={highlights}
                  meetId={id}
                  meetName={name}
                  details={details}
                  iconUrl={iconUrl}
                />
              ) : null}

              {[
                { label: "Intrasquad", rows: intrasquadRows },
                { label: "Competition", rows: competitionRows },
              ].map(({ label, rows }) =>
                rows.length > 0 ? (
                  <View key={label}>
                    <GroupLabel>{label}</GroupLabel>
                    <Panel clear>
                      {rows.map((row, index) => (
                        <PanelRow
                          key={`${row.label}-${index}`}
                          first={index === 0}
                          left={rowIcon(row.icon)}
                          title={row.label}
                          right={
                            "busy" in row && row.busy ? (
                              <ActivityIndicator size="small" color={c.textSecondary} />
                            ) : row.count != null ? (
                              <Text style={[metaStyle, { fontSize: 14 }]}>{row.count}</Text>
                            ) : undefined
                          }
                          chevron
                          onPress={row.onPress}
                        />
                      ))}
                    </Panel>
                  </View>
                ) : null
              )}

              {travelNotes.length > 0 || travelLinks.length > 0 ? (
                <View>
                  <GroupLabel>Travel</GroupLabel>
                  <Panel clear>
                    {travelNotes.map((note, index) => (
                      <PanelRow
                        key={note.label}
                        first={index === 0}
                        left={rowIcon(travelIconName(note.label))}
                        title={note.label}
                        subtitle={htmlPreview(note.html)}
                        subtitleLines={1}
                        onPress={() => setTravelNote(note)}
                      />
                    ))}
                    {travelLinks.map((link, index) => (
                      <PanelRow
                        key={link.label}
                        first={travelNotes.length === 0 && index === 0}
                        left={rowIcon(travelIconName(link.label))}
                        title={link.label}
                        onPress={() => setPreviewLink(link)}
                      />
                    ))}
                  </Panel>
                </View>
              ) : null}

              {photos.length > 0 ? (
                <View>
                  <GroupLabel>Photos</GroupLabel>
                  <Panel clear>
                    {photos.map((link, index) => (
                      <PanelRow
                        key={link.url}
                        first={index === 0}
                        left={rowIcon("photos")}
                        title={link.label}
                        onPress={() => setPreviewLink(link)}
                      />
                    ))}
                  </Panel>
                </View>
              ) : null}
              {hasInfo || highlights ? null : <EmptyPanel clear>No resources yet.</EmptyPanel>}
            </View>
          ) : null}

          {/* Only hidden while the overview shows, so its search, filters and place are still there after. */}
          <View
            onLayout={(e) => {
              summaryTop.current.team = e.nativeEvent.layout.y
              checkSummaryInView()
            }}
            style={[styles.view, view !== "team" && styles.hidden]}
          >
            {rosterEntries.length > 0 ? (
              <View
                onLayout={(e) => {
                  summaryTop.current.summary = e.nativeEvent.layout.y
                  checkSummaryInView()
                }}
              >
                <RosterSummarySection
                  onJumpRail={setJumpRail}
                  meetId={id}
                  meetName={name}
                  entries={rosterEntries as RosterSummaryEntry[]}
                  eventOrder={eventOrder}
                  details={details}
                  iconUrl={iconUrl}
                  hasHeatSheet={Boolean(asRecord(meet.heatSheetSummary) || asRecord(meet.finalsHeatSheetSummary))}
                  viewerAthleteId={viewer?.athleteId ? String(viewer.athleteId) : null}
                  // Heat & lane can be filled in until the meet is over.
                  canEdit={
                    isStaff && !(HEAT_LANE_LOCKS_AFTER_MEET && startsAt && meetHasEnded({ startsAt, endsAt, timeZone }))
                  }
                  onHeatLaneSaved={() => void load()}
                  scrollRef={scrollRef}
                  stickyY={summaryStickyY}
                  scrollInset={{ top: collapse.progressViewOffset, rest: collapse.restOffset }}
                  athleteTeams={athleteTeams}
                  athleteImages={athleteImages}
                />
              </View>
            ) : (
              <EmptyPanel clear>{"No entries yet. They show up here once the meet's entries or heat sheet are in."}</EmptyPanel>
            )}
          </View>
        </View>
      </AnimatedScrollView>
      {jumpRail && view === "team" && summaryInView && rosterEntries.length > 0 ? (
        <JumpRail
          label={jumpRail.label}
          items={jumpRail.items}
          position={jumpRail.position}
          onJump={jumpRail.onJump}
        />
      ) : null}
      {isStaff ? staffHeader : pageHeader}

      <FilePreviewModal
        open={previewLink !== null}
        title={previewLink?.label ?? "File preview"}
        url={previewLink?.url ?? ""}
        onClose={() => setPreviewLink(null)}
      />
      <FilePreviewModal {...sheet.preview} />
      {eventOrder ? (
        <EventOrderSheet order={eventOrder} visible={eventOrderOpen} onClose={() => setEventOrderOpen(false)} />
      ) : null}
      <SheetPresence open={travelNote !== null}>
        <BottomSheet visible scroll onClose={() => setTravelNote(null)} title={travelNote?.label}>
          {travelNote ? <FormattedText html={travelNote.html} /> : null}
        </BottomSheet>
      </SheetPresence>
      <SheetPresence open={isStaff && staffSheet === "travel"}>
        <MeetTravelSheet
          meetId={id}
          initial={{
            hotel: typeof meet.hotel === "string" ? meet.hotel : "",
            packingList: typeof meet.packingList === "string" ? meet.packingList : "",
            itinerary: typeof meet.itinerary === "string" ? meet.itinerary : "",
          }}
          onClose={() => setStaffSheet(null)}
          onSaved={load}
        />
      </SheetPresence>
      <SheetPresence open={isStaff && staffSheet === "settings"}>
        <MeetSettingsSheet
          meetId={id}
          scoringTable={meet.scoringTable}
          onClose={() => setStaffSheet(null)}
          onSaved={load}
        />
      </SheetPresence>
    </Screen>
  )
}

const styles = StyleSheet.create({
  titleRow: { alignItems: "center", flexDirection: "row", gap: spacing.sm, marginTop: spacing.xs },
  titleCopy: { flex: 1, minWidth: 0 },
  meta: { gap: 6, marginTop: spacing.sm },
  sections: { gap: spacing.lg, marginTop: spacing.lg },
  view: { gap: spacing.lg },
  hidden: { display: "none" },
})
