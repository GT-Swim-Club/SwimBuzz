import type { ScrollViewInstance, ViewInstance } from "react-native"
import { useCallback, useMemo, useRef, useState } from "react"
import { Alert, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native"
import { useLocalSearchParams, useRouter } from "expo-router"
import { useQuery } from "@tanstack/react-query"
import * as Sharing from "expo-sharing"
import { File, Paths } from "expo-file-system"
import {
  athletePreferredInitials,
  athletePreferredName,
  defaultSeason,
  formatOrdinal,
  formatSeasonLabel,
  formatTime,
  nationalsQualifiersPdfFilename,
} from "@swimbuzz/shared"
import { EmptyState, ErrorBlock, Screen, Skeleton, usePalette, softGold } from "@swimbuzz/ui"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { api, API_URL, getAccessToken } from "../../../src/lib/api"
import { Icon } from "../../../src/components/Icon"
import { useTabBarScrollPadding } from "../../../src/lib/tab-bar"
import { GalleryTile } from "../../../src/components/GalleryTile"
import {
  AnimatedScrollView,
  CollapsingTabHeader,
  useCollapsingHeader,
} from "../../../src/components/CollapsingTabHeader"
import { HeaderMenu, type MenuSection } from "../../../src/components/HeaderMenu"
import { JumpRail, jumpLetter, letterRailItems, useRailPosition } from "../../../src/components/JumpRail"
import { RecordsSection, type RecordsShare } from "../../../src/components/RecordsSection"
import { PanelSkeleton } from "../../../src/components/ListSkeletons"
import { SearchField } from "../../../src/components/SearchField"
import { FilterPill } from "../../../src/components/SheetOptions"
import { TextToggle } from "../../../src/components/TextToggle"
import { scrollToView, useScrolledTo } from "../../../src/lib/scroll-to-view"
import { usePullRefresh } from "../../../src/lib/use-pull-refresh"
import { useGalleryView } from "../../../src/lib/view-preferences"

type QualifierSwim = {
  id?: string
  event: string
  /** The event's number at Nationals for the athlete's gender, once a coach links the Nationals meet. */
  eventNumber?: number | null
  /** Where the time would have placed in last year's Nationals prelims, when that's known. */
  lastNationalsPlace?: number | null
  time?: string
  timeMs?: number
  cut?: string
  cutMs?: number
  meetName?: string
}

type QualifierAthlete = {
  athleteId: string
  athleteSlug?: string | null
  firstName: string
  lastName: string
  preferredName?: string | null
  gender: string
  events: QualifierSwim[]
}

type StandardsRow = { event: string; women: string; men: string }

/** The Nationals tab holds team records too: the native tab bar has no room for a sixth tab on Android. */
const VIEWS = [
  { value: "nationals", label: "Nationals" },
  { value: "records", label: "Records" },
] as const
type TabView = (typeof VIEWS)[number]["value"]

const GENDERS = [
  { value: "all", label: "All" },
  { value: "F", label: "Women" },
  { value: "M", label: "Men" },
] as const
type GenderFilter = (typeof GENDERS)[number]["value"]

function swimTime(swim: QualifierSwim) {
  return swim.time ?? (typeof swim.timeMs === "number" ? formatTime(swim.timeMs) : "")
}

/** How far under the cut a swim is, e.g. "−0.42" — the same label as the web page. */
function marginLabel(swim: QualifierSwim) {
  if (typeof swim.timeMs !== "number" || typeof swim.cutMs !== "number") return ""
  const diff = Math.max(0, swim.cutMs - swim.timeMs)
  if (diff === 0) return "0.00"
  const seconds = diff / 1000
  if (seconds < 60) return `−${seconds.toFixed(2)}`
  return `−${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(2).padStart(5, "0")}`
}

function cutsLabel(athlete: QualifierAthlete, showGender: boolean) {
  const cuts = `${athlete.events.length} ${athlete.events.length === 1 ? "cut" : "cuts"}`
  return showGender ? `${athlete.gender === "F" ? "Women" : "Men"} · ${cuts}` : cuts
}

function isBlankCut(value: string | undefined) {
  return !value || value === "--"
}

/**
 * The qualifiers as the tab shows them (season, course, gender, search), laid out as a PDF by the API
 * (like the web's Download PDF), ready for the share sheet.
 */
async function qualifiersPdfFile(params: { season: string; course: string; gender: GenderFilter; query: string }) {
  const sp = new URLSearchParams({ season: params.season, course: params.course })
  if (params.gender !== "all") sp.set("gender", params.gender)
  if (params.query.trim()) sp.set("q", params.query.trim())
  const token = await getAccessToken()
  const res = await fetch(`${API_URL}/api/qualifiers/pdf?${sp.toString()}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  })
  if (!res.ok) throw new Error("Could not create PDF")
  const bytes = new Uint8Array(await res.arrayBuffer())
  const file = new File(Paths.cache, nationalsQualifiersPdfFilename(params.season))
  if (file.exists) file.delete()
  await file.write(bytes)
  return file
}

export default function NationalsScreen() {
  const router = useRouter()
  const c = usePalette()
  const tabBarPad = useTabBarScrollPadding()
  const railPosition = useRailPosition()
  /** Set below, once the letters are known. */
  const onScrollRef = useRef((_offset: number) => {})
  const collapse = useCollapsingHeader({
    onScroll: ({ nativeEvent }) => onScrollRef.current(nativeEvent.contentOffset.y),
  })
  const styles = useMemo(() => makeStyles(c), [c])
  const [galleryView, setGalleryView] = useGalleryView("nationals")
  const gallery = galleryView === "gallery"
  const [seasonState, setSeasonState] = useState<string | null>(null)
  const [course, setCourse] = useState("SCY")
  const [gender, setGender] = useState<GenderFilter>("all")
  const [query, setQuery] = useState("")
  const [sharing, setSharing] = useState(false)
  const [recordsShare, setRecordsShare] = useState<RecordsShare | null>(null)
  // A "team record" notification opens this tab with ?view=records.
  const { view: viewParam } = useLocalSearchParams<{ view?: string }>()
  const [view, setView] = useState<TabView>(viewParam === "records" ? "records" : "nationals")
  const [seenViewParam, setSeenViewParam] = useState(viewParam)
  if (viewParam !== seenViewParam) {
    setSeenViewParam(viewParam)
    if (viewParam === "records") setView("records")
  }

  const {
    data: seasons = [],
    refetch: refetchSeasons,
    isPending: seasonsPending,
  } = useQuery({
    queryKey: ["seasons"],
    queryFn: () => api.listSeasons(),
  })
  const season = seasonState ?? defaultSeason(seasons) ?? null

  const {
    data: qualifiersData,
    isPending,
    error,
    refetch: refetchQualifiers,
  } = useQuery({
    queryKey: ["qualifiers", season, course],
    queryFn: () => api.getQualifiers({ season: season as string, course }),
    enabled: Boolean(season),
  })
  // Only a genuinely new (season, course) pair shows a spinner — TanStack
  // Query serves cached data for a previously-visited pair instantly.
  const loading = seasonsPending || (Boolean(season) && isPending)
  const refresh = useCallback(
    () => Promise.all([refetchSeasons(), season ? refetchQualifiers() : null]),
    [refetchSeasons, refetchQualifiers, season]
  )
  const pull = usePullRefresh(refresh)

  const viewerAthleteId = qualifiersData?.viewerAthleteId ?? null
  // "’26": the year of last season's Nationals each swim's place ranks against.
  const lastNationalsYear = qualifiersData?.lastNationalsYear ?? null
  const rankYear = lastNationalsYear ? `’${String(lastNationalsYear).slice(-2)}` : null
  // Offer a course switch only when the season has standards in a course other than SCY.
  const courses = useMemo(() => {
    const list = qualifiersData?.courses ?? []
    return list.some((value) => value !== "SCY") ? [...new Set(["SCY", ...list])] : []
  }, [qualifiersData?.courses])

  const set = qualifiersData?.set as { yearLabel?: string | null; course?: string } | null | undefined
  const hasStandards = Boolean(set)
  const standardsTitle = `${set?.yearLabel ? `${set.yearLabel} ` : ""}Nationals Standards`

  const qualifiers = useMemo<QualifierAthlete[]>(
    () => (Array.isArray(qualifiersData?.qualifiers) ? (qualifiersData.qualifiers as QualifierAthlete[]) : []),
    [qualifiersData],
  )
  const genderQualifiers = useMemo(
    () => (gender === "all" ? qualifiers : qualifiers.filter((athlete) => athlete.gender === gender)),
    [qualifiers, gender],
  )

  const needle = query.trim().toLowerCase()

  // Alphabetical from the server, with you first; a search matches names or events.
  const filteredQualifiers = useMemo(() => {
    const matches = needle
      ? genderQualifiers.filter((athlete) => {
          const names = [athlete.firstName, athlete.lastName, athlete.preferredName ?? ""]
          return (
            names.some((name) => name.toLowerCase().includes(needle)) ||
            athlete.events.some((swim) => swim.event.toLowerCase().includes(needle))
          )
        })
      : genderQualifiers
    return [...matches].sort(
      (a, b) => Number(b.athleteId === viewerAthleteId) - Number(a.athleteId === viewerAthleteId),
    )
  }, [genderQualifiers, needle, viewerAthleteId])

  // The letter rail: each letter's first qualifier (you, pinned at the top, aside).
  const scrollRef = useRef<ScrollViewInstance>(null)
  const athleteViews = useRef(new Map<string, ViewInstance>())
  const firstByLetter = useMemo(() => {
    const first = new Map<string, string>()
    for (const athlete of filteredQualifiers) {
      if (athlete.athleteId === viewerAthleteId) continue
      const letter = jumpLetter(athlete.lastName)
      if (!first.has(letter)) first.set(letter, athlete.athleteId)
    }
    return first
  }, [filteredQualifiers, viewerAthleteId])
  const railItems = useMemo(() => letterRailItems(new Set(firstByLetter.keys())), [firstByLetter])
  const athleteViewRef = (athleteId: string) => (view: ViewInstance | null) => {
    if (view) athleteViews.current.set(athleteId, view)
    else athleteViews.current.delete(athleteId)
  }
  function jumpToLetter(letter: string, animated: boolean) {
    scrollToView(
      scrollRef.current,
      athleteViews.current.get(firstByLetter.get(letter) ?? ""),
      { top: collapse.progressViewOffset, rest: collapse.restOffset },
      animated
    )
  }

  const trackLetter = useScrolledTo({
    scrollRef,
    top: collapse.progressViewOffset,
    targets: () => [...firstByLetter].map(([letter, id]) => [letter, athleteViews.current.get(id)] as const),
    onChange: railPosition.set,
  })
  onScrollRef.current = trackLetter

  // The records view's scroller, and where RecordsSection sits in it, so a record can scroll to its history card.
  const recordsScrollRef = useRef<ScrollViewInstance>(null)
  const recordsSectionYRef = useRef(0)

  const standardRows = useMemo<StandardsRow[]>(() => {
    const rows = Array.isArray(qualifiersData?.standards) ? qualifiersData.standards : []
    return rows.filter((row) => {
      if (needle && !row.event.toLowerCase().includes(needle)) return false
      if (gender === "F") return !isBlankCut(row.women)
      if (gender === "M") return !isBlankCut(row.men)
      return true
    })
  }, [qualifiersData, needle, gender])

  const cutCount = genderQualifiers.reduce((sum, athlete) => sum + athlete.events.length, 0)
  const showGender = gender === "all"
  async function sharePdf() {
    if (!season) return
    setSharing(true)
    try {
      const file = await qualifiersPdfFile({ season, course, gender, query })
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert("Sharing unavailable", "This device can't open the share sheet.")
        return
      }
      await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf" })
    } catch (err) {
      Alert.alert("Could not share PDF", err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setSharing(false)
    }
  }

  const openAthlete = (athlete: QualifierAthlete) => router.push(`/roster/${athlete.athleteSlug || athlete.athleteId}`)

  const menuSections: MenuSection[] =
    view === "records"
      ? [
          {
            items: recordsShare
              ? [
                  ...(recordsShare.saveToPhotos
                    ? [
                        {
                          label: "Save to Photos",
                          symbol: "photo",
                          disabled: recordsShare.busy,
                          onPress: recordsShare.saveToPhotos,
                        },
                      ]
                    : []),
                  {
                    label: "Share PDF",
                    symbol: "square.and.arrow.up",
                    disabled: recordsShare.busy,
                    onPress: recordsShare.sharePdf,
                  },
                ]
              : [],
          },
        ]
      : [
          {
            items: [
              { label: "List", symbol: "list.bullet", selected: !gallery, onPress: () => setGalleryView("list") },
              {
                label: "Gallery",
                symbol: "square.grid.2x2",
                selected: gallery,
                onPress: () => setGalleryView("gallery"),
              },
            ],
          },
          {
            items:
              season && hasStandards
                ? [
                    {
                      label: "Share PDF",
                      symbol: "square.and.arrow.up",
                      disabled: sharing,
                      onPress: () => void sharePdf(),
                    },
                  ]
                : [],
          },
        ]
  const pageHeader = (
    <CollapsingTabHeader
      title="Nationals"
      header={collapse.header}
      rightAction={
        menuSections.some((section) => section.items.length > 0) ? (
          <HeaderMenu
            label={view === "records" ? "Records options" : "Nationals options"}
            busy={view === "records" ? recordsShare?.busy : sharing}
            sections={menuSections}
          />
        ) : undefined
      }
    />
  )

  const viewToggle = <TextToggle options={VIEWS} value={view} onChange={setView} style={styles.viewSwitch} />

  if (view === "records") {
    return (
      <Screen style={styles.screen}>
        <AnimatedScrollView
          {...collapse.scrollProps}
          key="records"
          ref={recordsScrollRef}
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={{ paddingBottom: tabBarPad, paddingTop: collapse.paddingTop }}
          showsVerticalScrollIndicator={false}
        >
          {viewToggle}
          <View onLayout={(e) => (recordsSectionYRef.current = e.nativeEvent.layout.y)}>
            <RecordsSection
              onShareChange={setRecordsShare}
              onScrollTo={(y) =>
                recordsScrollRef.current?.scrollTo({
                  // Land just below the floating header.
                  y: Math.max(
                    collapse.restOffset,
                    recordsSectionYRef.current + y - spacing.sm - collapse.progressViewOffset
                  ),
                  animated: true,
                })
              }
            />
          </View>
        </AnimatedScrollView>
        {pageHeader}
      </Screen>
    )
  }

  function renderStandards() {
    if (standardRows.length === 0) return null
    const both = gender === "all"
    return (
      <View style={styles.group}>
        <Text style={styles.groupTitle}>{standardsTitle.toUpperCase()}</Text>
        <View style={styles.card}>
          <View style={[styles.standardRow, styles.standardHead]}>
            {both ? <Text style={[styles.columnLabel, styles.sideCell]}>WOMEN</Text> : null}
            <Text style={[styles.columnLabel, styles.eventCell]}>EVENT</Text>
            <Text style={[styles.columnLabel, styles.sideCell]}>{both ? "MEN" : gender === "F" ? "WOMEN" : "MEN"}</Text>
          </View>
          {standardRows.map((row, index) => {
            const cell = (value: string) => (
              <Text style={[styles.sideCell, isBlankCut(value) ? styles.blankCut : styles.cutTime]}>
                {isBlankCut(value) ? "—" : value}
              </Text>
            )
            return (
              <View key={`${row.event}|${index}`} style={[styles.standardRow, index > 0 && styles.rowDivider]}>
                {both ? cell(row.women) : null}
                <Text style={[styles.eventCell, styles.standardEvent]}>{row.event}</Text>
                {cell(both ? row.men : gender === "F" ? row.women : row.men)}
              </View>
            )
          })}
        </View>
      </View>
    )
  }

  function renderQualifiers() {
    if (filteredQualifiers.length === 0) {
      return (
        <EmptyState
          title={needle ? "No matching qualifiers" : "No qualifiers yet"}
          body={
            needle
              ? `No qualifiers match “${query.trim()}”.`
              : "No athletes have an individual Nationals cut this season yet. The standards are below."
          }
        />
      )
    }
    if (gallery) {
      return (
        <View style={styles.galleryGrid}>
          {filteredQualifiers.map((athlete) => {
            const isMe = athlete.athleteId === viewerAthleteId
            const events = athlete.events.map((swim) => swim.event).join(", ")
            return (
              <View
                key={athlete.athleteId}
                ref={athleteViewRef(athlete.athleteId)}
                collapsable={false}
                style={styles.galleryItem}
              >
                <GalleryTile
                  title={athletePreferredName(athlete)}
                  titleAdornment={isMe ? <YouPill styles={styles} /> : undefined}
                  subtitle={`${cutsLabel(athlete, showGender)} · ${events}`}
                  onPress={() => openAthlete(athlete)}
                />
              </View>
            )
          })}
        </View>
      )
    }
    return (
      <View style={[styles.card, styles.listCard]}>
        {filteredQualifiers.map((athlete, index) => {
          const name = athletePreferredName(athlete)
          const isMe = athlete.athleteId === viewerAthleteId
          return (
            <Pressable
              key={athlete.athleteId}
              ref={athleteViewRef(athlete.athleteId)}
              accessibilityRole="button"
              accessibilityLabel={`View ${name}'s profile`}
              onPress={() => openAthlete(athlete)}
              style={({ pressed }) => [
                styles.athleteRow,
                index > 0 && styles.rowDivider,
                isMe && styles.meRow,
                pressed && styles.rowPressed,
              ]}
            >
              <View style={styles.athleteHead}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{athletePreferredInitials(athlete)}</Text>
                </View>
                <View style={styles.athleteContent}>
                  <View style={styles.nameLine}>
                    <Text numberOfLines={1} style={styles.athleteName}>
                      {name}
                    </Text>
                    {isMe ? <YouPill styles={styles} /> : null}
                  </View>
                  <Text style={styles.athleteMeta}>{cutsLabel(athlete, showGender)}</Text>
                </View>
                <Icon name="chevronRight" size={16} color={c.textQuaternary} />
              </View>
              <View style={styles.cutLines}>
                {athlete.events.map((swim, swimIndex) => {
                  const margin = marginLabel(swim)
                  return (
                    <View key={swim.id ?? `${swim.event}-${swimIndex}`} style={styles.cutLine}>
                      <View style={styles.cutEventLead}>
                        {swim.eventNumber ? (
                          <View style={styles.eventBadge}>
                            <Text style={styles.eventBadgeText}>{swim.eventNumber}</Text>
                          </View>
                        ) : null}
                        <Text numberOfLines={1} style={styles.cutEvent}>
                          {swim.event}
                        </Text>
                      </View>
                      <Text style={styles.cutTimeText}>
                        {swimTime(swim)}
                        {margin ? <Text style={styles.cutMargin}>{`  ${margin}`}</Text> : null}
                        {swim.lastNationalsPlace && rankYear ? (
                          <Text style={styles.cutPlace}>
                            <Text style={styles.cutPlaceLabel}>{`  ${rankYear} Rank `}</Text>
                            {formatOrdinal(swim.lastNationalsPlace)}
                          </Text>
                        ) : null}
                      </Text>
                    </View>
                  )
                })}
              </View>
            </Pressable>
          )
        })}
      </View>
    )
  }

  return (
    <Screen style={styles.screen}>
      <AnimatedScrollView
        {...collapse.scrollProps}
        ref={scrollRef}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{ paddingBottom: tabBarPad, paddingTop: collapse.paddingTop }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl {...pull} progressViewOffset={collapse.progressViewOffset} />
        }
      >
        {viewToggle}
        <View style={styles.filterRow}>
          <SearchField value={query} onChange={setQuery} placeholder="Name or event" />
        </View>
        <View style={[styles.filterRow, styles.lastFilterRow]}>
          <TextToggle options={GENDERS} value={gender} onChange={setGender} style={styles.genderSwitch} />
          {season ? (
            <FilterPill
              label={formatSeasonLabel(season)}
              accessibilityLabel={`Season: ${formatSeasonLabel(season)}`}
              options={seasons.map((s) => ({ value: s, label: formatSeasonLabel(s) }))}
              value={season}
              onPick={(value) => {
                setSeasonState(value)
                // Courses differ by season; start each season on SCY.
                setCourse("SCY")
              }}
            />
          ) : null}
        </View>
        {courses.length > 0 ? (
          <TextToggle
            options={courses.map((value) => ({ value, label: value }))}
            value={course}
            onChange={setCourse}
            style={styles.courseSwitch}
          />
        ) : null}

        {error ? <ErrorBlock message={error instanceof Error ? error.message : "Failed to load qualifiers"} /> : null}

        {loading ? (
          <>
            <Skeleton style={{ borderRadius: 14, height: 62, marginBottom: spacing.md }} />
            <PanelSkeleton rows={7} />
          </>
        ) : !season ? (
          <EmptyState title="No seasons yet" />
        ) : !hasStandards ? (
          <EmptyState
            title={`No standards for ${formatSeasonLabel(season)}`}
            body={
              course === "SCY"
                ? "Coaches haven't uploaded the Nationals qualifying times for this season yet."
                : `No ${course} qualifying times for this season.`
            }
          />
        ) : (
          <>
            <View style={styles.summaryCard}>
              <View>
                <Text style={styles.summaryNumber}>{genderQualifiers.length}</Text>
                <Text style={styles.summaryLabel}>{genderQualifiers.length === 1 ? "qualifier" : "qualifiers"}</Text>
              </View>
              <View style={styles.summaryRule} />
              <View style={styles.summaryCopy}>
                <Text style={styles.summaryTitle}>{standardsTitle}</Text>
                <Text style={styles.summaryDetail}>
                  {`${set?.course ?? course} · ${cutCount} ${cutCount === 1 ? "cut" : "cuts"}`}
                </Text>
              </View>
            </View>

            {renderQualifiers()}
            {renderStandards()}
          </>
        )}
      </AnimatedScrollView>
      {!loading && hasStandards ? (
        <JumpRail label="Jump to letter" items={railItems} position={railPosition} onJump={jumpToLetter} />
      ) : null}
      {pageHeader}
    </Screen>
  )
}

function YouPill({ styles }: { styles: ReturnType<typeof makeStyles> }) {
  return (
    <View style={styles.youPill}>
      <Text style={styles.youPillText}>You</Text>
    </View>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    // Tab home screen: the floating header and tab bar inset the content.
    screen: { paddingBottom: 0, paddingTop: 0 },
    viewSwitch: { marginBottom: spacing.sm },
    filterRow: { alignItems: "center", flexDirection: "row", gap: spacing.xxs, marginBottom: spacing.xs },
    lastFilterRow: { gap: spacing.xs, marginBottom: spacing.md },
    courseSwitch: { marginBottom: spacing.md },
    genderSwitch: { flex: 1, minWidth: 0 },
    card: {
      backgroundColor: c.bgContainer,
      borderColor: c.borderSecondary,
      borderRadius: 14,
      borderWidth: 1,
      overflow: "hidden",
    },
    listCard: { marginBottom: spacing.lg },
    summaryCard: {
      alignItems: "center",
      backgroundColor: c.primaryBg,
      borderColor: c.primaryBorder,
      borderRadius: 14,
      borderWidth: 1,
      flexDirection: "row",
      marginBottom: spacing.md,
      padding: spacing.sm,
    },
    summaryNumber: {
      color: c.primaryText,
      fontSize: 27,
      fontVariant: ["tabular-nums"],
      fontWeight: "800",
      letterSpacing: -0.8,
      lineHeight: 35,
    },
    summaryLabel: { color: c.primaryText, fontSize: 11, fontWeight: "600" },
    summaryRule: {
      backgroundColor: c.primaryBorderHover,
      height: 32,
      marginHorizontal: spacing.sm,
      width: 1,
    },
    summaryCopy: { flex: 1 },
    summaryTitle: { color: c.primaryText, fontSize: 15, fontWeight: "800" },
    summaryDetail: {
      color: c.accent,
      fontSize: 13,
      fontWeight: "600",
      marginTop: 2,
    },
    athleteRow: { paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
    meRow: { backgroundColor: c.primaryBg },
    rowPressed: { backgroundColor: c.bgHover },
    rowDivider: {
      borderTopColor: c.borderSecondary,
      borderTopWidth: StyleSheet.hairlineWidth,
    },
    athleteHead: { alignItems: "center", flexDirection: "row" },
    avatar: {
      alignItems: "center",
      backgroundColor: c.primaryBgHover,
      borderRadius: 16,
      height: 32,
      justifyContent: "center",
      marginRight: spacing.sm,
      width: 32,
    },
    avatarText: { color: c.primaryText, fontSize: 12, fontWeight: "800" },
    athleteContent: { flex: 1, minWidth: 0 },
    nameLine: { alignItems: "center", flexDirection: "row", gap: 6 },
    athleteName: {
      color: c.text,
      flexShrink: 1,
      fontSize: 16,
      fontWeight: "700",
    },
    athleteMeta: { color: c.textSecondary, fontSize: 12, marginTop: 1 },
    youPill: {
      backgroundColor: softGold(c).backgroundColor, borderColor: softGold(c).borderColor, borderWidth: 1,
      borderRadius: 999,
      paddingHorizontal: 6,
    },
    youPillText: {
      color: c.accent,
      fontSize: 11,
      fontWeight: "700",
      lineHeight: 16,
    },
    cutLines: { gap: 4, marginTop: spacing.xs },
    cutLine: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.sm,
      justifyContent: "space-between",
    },
    cutEventLead: { alignItems: "center", flexDirection: "row", flexShrink: 1, gap: spacing.xs },
    // Gold-outlined, like the web EventBadge.
    eventBadge: {
      alignItems: "center",
      justifyContent: "center",
      minWidth: 20,
      height: 20,
      paddingHorizontal: 3,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: c.accent,
      backgroundColor: c.primaryBg,
    },
    eventBadgeText: { color: c.accent, fontSize: 10, fontWeight: "700", fontVariant: ["tabular-nums"] },
    cutEvent: {
      color: c.textSecondary,
      flexShrink: 1,
      fontSize: 14,
      fontWeight: "600",
    },
    cutTimeText: {
      color: c.text,
      fontSize: 14,
      fontVariant: ["tabular-nums"],
      fontWeight: "700",
    },
    cutMargin: { color: c.successText, fontSize: 12, fontWeight: "600" },
    // Last year's Nationals place, like a result's place after its time.
    cutPlace: { color: c.textSecondary, fontSize: 12, fontWeight: "500" },
    // "’26 Rank" names the place, lighter than it.
    cutPlaceLabel: { color: c.textTertiary, fontSize: 11, fontWeight: "400" },
    group: { marginBottom: spacing.md },
    groupTitle: {
      color: c.accent,
      fontSize: 12,
      fontWeight: "700",
      letterSpacing: 0.4,
      marginBottom: spacing.xs,
      paddingHorizontal: spacing.xxs,
    },
    standardHead: {
      backgroundColor: c.fillSecondary,
      minHeight: 0,
      paddingVertical: 6,
    },
    standardRow: {
      alignItems: "center",
      flexDirection: "row",
      minHeight: 44,
      paddingHorizontal: spacing.xs,
    },
    columnLabel: {
      color: c.textTertiary,
      fontSize: 11,
      fontWeight: "700",
      letterSpacing: 1,
      textAlign: "center",
    },
    sideCell: { flex: 1, textAlign: "center" },
    eventCell: { flex: 1.3, textAlign: "center" },
    standardEvent: { color: c.text, fontSize: 15, fontWeight: "600" },
    cutTime: {
      color: c.text,
      fontSize: 15,
      fontVariant: ["tabular-nums"],
      fontWeight: "600",
    },
    blankCut: { color: c.textTertiary, fontSize: 15 },
    galleryGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      marginHorizontal: -spacing.xxs,
      marginBottom: spacing.lg,
    },
    galleryItem: { width: "50%" },
  })
}
