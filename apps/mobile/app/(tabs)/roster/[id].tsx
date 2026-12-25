import { useCallback, useMemo, useState } from "react"
import { Alert, Linking, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native"
import { useLocalSearchParams, useRouter } from "expo-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  athleteDisplayName,
  athleteSeasonInView,
  currentSeason,
  effectiveYearBySeason,
  formatAcademicYear,
  formatMonthYear,
  formatSeasonLabel,
  formatTime,
  markUnofficial,
  UNOFFICIAL_FOOTNOTE,
  isStaffRole,
  type StaffTitle,
} from "@swimbuzz/shared"
import { ErrorBlock, Muted, Screen, SheetPresence, usePalette } from "@swimbuzz/ui"
import { spacing } from "@swimbuzz/tokens"
import { api } from "../../../src/lib/api"
import { useAuth } from "../../../src/lib/auth"
import { useTabBarScrollPadding } from "../../../src/lib/tab-bar"
import { usePullRefresh } from "../../../src/lib/use-pull-refresh"
import {
  bestByEventCourse,
  COURSES,
  personalBests,
  swimsByMeet,
  type SwimCourse,
  type SwimRow,
} from "../../../src/components/athlete-swims"
import { AnimatedScrollView, CollapsingTabHeader, useCollapsingHeader } from "../../../src/components/CollapsingTabHeader"
import { AthleteStatusIcons } from "../../../src/components/AthleteStatusIcons"
import { useAthleteActions } from "../../../src/lib/item-actions"
import { AthleteCcsIdPanel } from "../../../src/components/AthleteCcsIdPanel"
import { AthleteSeasonsPanel } from "../../../src/components/AthleteSeasonsPanel"
import { HeaderMenu, type MenuSection } from "../../../src/components/HeaderMenu"
import { PageSkeleton } from "../../../src/components/ListSkeletons"
import { LogSwimSheet } from "../../../src/components/LogSwimSheet"
import { MetaLine, PageTitle } from "../../../src/components/PageHeader"
import { EmptyPanel, GroupLabel, Panel, PanelRow } from "../../../src/components/Panel"
import { RemoveSeasonsSheet } from "../../../src/components/RemoveSeasonsSheet"
import { StaffBadge } from "../../../src/components/StaffBadge"
import { ToolbarButton } from "../../../src/components/TabToolbar"
import { TextToggle } from "../../../src/components/TextToggle"
import { UserAvatar } from "../../../src/components/UserAvatar"

/** Meets shown in the history before "Show more", and added by each tap. */
const HISTORY_PAGE = 8

const VIEWS = [
  { value: "times", label: "Times" },
  { value: "history", label: "History" },
] as const
type AthleteView = (typeof VIEWS)[number]["value"]

const NO_SWIMS: SwimRow[] = []

function genderLabel(gender: unknown) {
  if (gender === "F") return "Women"
  if (gender === "M") return "Men"
  return null
}

const swimTime = (swim: SwimRow) =>
  typeof swim.timeMs === "number" ? markUnofficial(formatTime(swim.timeMs), swim.meetRef?.unofficial) : "—"

/** "2024–2025", "2023–2026" for a run of seasons, or a list when there are gaps. */
function seasonsSummary(seasons: string[]): string {
  const ordered = [...new Set(seasons)].sort()
  if (ordered.length === 0) return ""
  const years = ordered.map((season) => season.match(/\d{4}/g)?.map(Number) ?? [])
  const unbroken = years.every(
    (span, index) => span.length === 2 && (index === 0 || span[0] === years[index - 1][1])
  )
  if (unbroken) return `${years[0][0]}–${years[years.length - 1][1]}`
  return ordered.reverse().map(formatSeasonLabel).join(", ")
}

export default function AthleteDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const c = usePalette()
  const { user } = useAuth()
  const tabBarPad = useTabBarScrollPadding()
  const collapse = useCollapsingHeader({ largeTitle: true })
  const pageHeader = <CollapsingTabHeader title="" header={collapse.header} back={{ fallbackHref: "/roster" }} />
  const [importing, setImporting] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [logOpen, setLogOpen] = useState(false)
  const [seasonSheetOpen, setSeasonSheetOpen] = useState(false)
  const [seasonsToRemove, setSeasonsToRemove] = useState<Set<string>>(new Set())
  const [removingSeasons, setRemovingSeasons] = useState(false)
  const [savingYears, setSavingYears] = useState(false)
  const [savingGender, setSavingGender] = useState(false)
  const [savingCcsId, setSavingCcsId] = useState(false)
  const [courseChoice, setCourseChoice] = useState<SwimCourse | null>(null)
  const [view, setView] = useState<AthleteView>("times")
  const [historyShown, setHistoryShown] = useState(HISTORY_PAGE)
  const queryClient = useQueryClient()
  const athleteActions = useAthleteActions()

  const {
    data: athlete,
    isPending,
    error,
    refetch,
  } = useQuery({
    queryKey: ["athlete", id],
    queryFn: () => api.getAthlete(id as string),
    enabled: Boolean(id),
  })
  const load = useCallback(() => refetch(), [refetch])
  const pull = usePullRefresh(load)

  const swims = Array.isArray(athlete?.swims) ? (athlete.swims as SwimRow[]) : NO_SWIMS
  const relaySplits = Array.isArray(athlete?.relaySplits) ? (athlete.relaySplits as SwimRow[]) : NO_SWIMS

  // Only the courses they've swum, on the one they swim most (SCY for nearly everyone) to start.
  const courses = useMemo(() => {
    const all = [...swims, ...relaySplits]
    return COURSES.filter((course) => all.some((swim) => swim.course === course))
  }, [swims, relaySplits])
  const course = courseChoice && courses.includes(courseChoice) ? courseChoice : courses[0] ?? "SCY"
  const bests = useMemo(() => personalBests(swims, relaySplits, course), [swims, relaySplits, course])
  const pbCount = useMemo(() => bestByEventCourse(swims).size, [swims])
  const history = useMemo(() => swimsByMeet([...swims, ...relaySplits]), [swims, relaySplits])

  if (!id || !athlete) {
    return (
      <Screen style={{ paddingTop: spacing.xs + collapse.progressViewOffset }}>
        {id && isPending ? (
          <PageSkeleton icon toggle label="Loading athlete" />
        ) : (
          <ErrorBlock message={!id ? "Not found" : error instanceof Error ? error.message : "Failed to load athlete"} />
        )}
        {pageHeader}
      </Screen>
    )
  }

  const firstName = String(athlete.firstName ?? "")
  const lastName = String(athlete.lastName ?? "")
  const preferredName = typeof athlete.preferredName === "string" ? athlete.preferredName : null
  const name = athleteDisplayName({ firstName, lastName, preferredName })
  const seasons = Array.isArray(athlete.seasons) ? (athlete.seasons as string[]) : []
  const isOwn = !!user && typeof athlete.userId === "string" && athlete.userId === user.id
  const isStaff = !!user && isStaffRole(user.role)
  const canManage = isOwn || isStaff
  const swimCloudIds = Array.isArray(athlete.swimCloudIds) ? athlete.swimCloudIds : []
  const staffTitle = (athlete.user as { staffTitle?: StaffTitle | null } | undefined)?.staffTitle ?? null
  // The year for the running season, else their newest; a past season's year names the season.
  const yearBySeason = effectiveYearBySeason({
    yearBySeason: athlete.yearBySeason,
    year: typeof athlete.year === "string" ? athlete.year : null,
    seasons,
  })
  const yearSeason = athleteSeasonInView(seasons)
  const yearInView = yearSeason ? yearBySeason[yearSeason] : undefined
  const yearLabel = yearInView
    ? `${formatAcademicYear(yearInView)}${yearSeason !== currentSeason() ? ` (${formatSeasonLabel(yearSeason!)})` : ""}`
    : null

  async function saveYear(season: string, year: string | null): Promise<boolean> {
    if (!id) return false
    setSavingYears(true)
    try {
      // Every season's year goes along: a year only guessed from their latest one isn't stored yet.
      const next = Object.fromEntries(seasons.map((s) => [s, s === season ? year : (yearBySeason[s] ?? null)]))
      await api.updateAthlete(id, { yearBySeason: next })
      await Promise.all([refetch(), queryClient.invalidateQueries({ queryKey: ["athletes"] })])
      return true
    } catch (err) {
      Alert.alert("Could not save year", err instanceof Error ? err.message : "Something went wrong")
      return false
    } finally {
      setSavingYears(false)
    }
  }

  async function saveCcsId(ccsId: string | null): Promise<boolean> {
    if (!id) return false
    setSavingCcsId(true)
    try {
      await api.updateAthlete(id, { ccsId })
      await refetch()
      return true
    } catch (err) {
      Alert.alert("Could not save CCS ID", err instanceof Error ? err.message : "Something went wrong")
      return false
    } finally {
      setSavingCcsId(false)
    }
  }

  async function saveGender(gender: "M" | "F") {
    if (!id) return
    setSavingGender(true)
    try {
      await api.updateAthlete(id, { gender })
      await Promise.all([refetch(), queryClient.invalidateQueries({ queryKey: ["athletes"] })])
    } catch (err) {
      Alert.alert("Could not save gender", err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setSavingGender(false)
    }
  }

  async function requestImport() {
    if (!id) return
    setImporting(true)
    await athleteActions.requestImport(id)
    setImporting(false)
  }

  /** On more than one season, first offer taking them off some; otherwise straight to delete. */
  function startRemoveAthlete() {
    if (seasons.length > 1) {
      setSeasonsToRemove(new Set())
      setSeasonSheetOpen(true)
    } else {
      confirmDeleteAthlete()
    }
  }

  async function removeSeasons() {
    if (!id || seasonsToRemove.size === 0) return
    setRemovingSeasons(true)
    try {
      await api.removeAthleteSeasons(id, [...seasonsToRemove])
      setSeasonSheetOpen(false)
      await Promise.all([refetch(), queryClient.invalidateQueries({ queryKey: ["athletes"] })])
    } catch (err) {
      Alert.alert(
        "Could not remove from season",
        err instanceof Error ? err.message : "Something went wrong"
      )
    } finally {
      setRemovingSeasons(false)
    }
  }

  /** From the season sheet, the alert shows over it, so Cancel goes back to picking seasons. */
  function confirmDeleteAthlete() {
    if (!id) return
    athleteActions.confirmDelete(id, seasons.length, {
      onStart: () => setDeleting(true),
      onDone: () => {
        setSeasonSheetOpen(false)
        router.replace("/roster")
      },
      onError: () => setDeleting(false),
    })
  }

  const menuSections: MenuSection[] = [
    {
      items: swimCloudIds.map((swimCloudId, index) => ({
        label: index > 0 ? `Open SwimCloud ${index + 1}` : "Open SwimCloud",
        symbol: "arrow.up.right.square",
        onPress: () => void Linking.openURL(`https://www.swimcloud.com/swimmer/${swimCloudId}/`),
      })),
    },
    {
      items: [
        ...(canManage
          ? [
              {
                label: "Request import",
                symbol: "square.and.arrow.down",
                disabled: importing,
                onPress: () => void requestImport(),
              },
            ]
          : []),
      ],
    },
    {
      title: "Team",
      submenu: { symbol: "person.2" },
      items: isStaff
        ? (["F", "M"] as const).map((value) => ({
            label: value === "F" ? "Women" : "Men",
            selected: athlete.gender === value,
            disabled: savingGender,
            onPress: () => {
              if (athlete.gender !== value) void saveGender(value)
            },
          }))
        : [],
    },
    {
      items: isStaff
        ? [
            {
              label: seasons.length > 1 ? "Remove athlete" : "Delete athlete",
              symbol: "trash",
              destructive: true,
              disabled: deleting,
              onPress: startRemoveAthlete,
            },
          ]
        : [],
    },
  ]
  const actionsHeader = (
    <CollapsingTabHeader
      title={name}
      header={collapse.header}
      back={{ fallbackHref: "/roster" }}
      rightAction={
        menuSections.some((section) => section.items.length > 0) ? (
          <HeaderMenu label="More actions" busy={importing || deleting || savingGender} sections={menuSections} />
        ) : undefined
      }
      rightPrimary={
        isStaff ? (
          <ToolbarButton icon="plus" label="Log swim" variant="headerPrimary" onPress={() => setLogOpen(true)} />
        ) : undefined
      }
    />
  )

  return (
    <Screen style={{ paddingBottom: 0, paddingTop: 0 }}>
      <AnimatedScrollView
        {...collapse.scrollProps}
        contentContainerStyle={{ paddingBottom: tabBarPad, paddingTop: collapse.paddingTop }}
        refreshControl={<RefreshControl {...pull} progressViewOffset={collapse.progressViewOffset} />}
      >
        <View style={styles.titleRow}>
          <UserAvatar
            image={(athlete.user as { image?: string | null } | undefined)?.image}
            name={`${preferredName || firstName} ${lastName}`}
            size={56}
          />
          <View style={styles.titleCopy}>
            <PageTitle>{name}</PageTitle>
            {/* Staff badge, then physical / concussion test / SwimCloud times status (staff, or your own). */}
            {staffTitle || canManage ? (
              <View style={styles.badges}>
                {staffTitle ? <StaffBadge title={staffTitle} size={18} /> : null}
                {canManage ? (
                  <AthleteStatusIcons
                    canEdit={isStaff}
                    athleteId={id}
                    swimCloudIds={swimCloudIds}
                    timesSyncedAt={typeof athlete.timesSyncedAt === "string" ? athlete.timesSyncedAt : null}
                    onRequestImport={() => void requestImport()}
                  />
                ) : null}
              </View>
            ) : null}
          </View>
        </View>

        <View style={styles.meta}>
          <MetaLine icon="user">{[genderLabel(athlete.gender), yearLabel].filter(Boolean).join(" · ") || "Athlete"}</MetaLine>
          {seasons.length > 0 ? (
            <MetaLine icon="calendar">
              {`${seasonsSummary(seasons)}${seasons.length > 1 ? ` · ${seasons.length} seasons` : ""}`}
            </MetaLine>
          ) : null}
          {swims.length > 0 ? (
            <MetaLine icon="stopwatch">
              {`${pbCount} PB${pbCount === 1 ? "" : "s"} · ${swims.length} swim${swims.length === 1 ? "" : "s"}`}
            </MetaLine>
          ) : null}
        </View>

        {error ? (
          <ErrorBlock message={error instanceof Error ? error.message : "Failed to load athlete"} />
        ) : null}

        <View style={styles.sections}>
          <TextToggle options={VIEWS} value={view} onChange={setView} />

          {view === "times" ? (
            <View>
              <GroupLabel>Personal bests</GroupLabel>
              {courses.length > 1 ? (
                <TextToggle
                  options={courses.map((value) => ({ value, label: value }))}
                  value={course}
                  onChange={setCourseChoice}
                  style={styles.courseToggle}
                />
              ) : null}
              {bests.length === 0 ? (
                <EmptyPanel>No times yet.</EmptyPanel>
              ) : (
                <Panel>
                  {bests
                    .flatMap(({ event, flat, split }) => [
                      ...(flat ? [{ event, swim: flat, isSplit: false, hasProgression: true }] : []),
                      // Progression charts flat-start swims, so a split-only event has nothing to open.
                      ...(split ? [{ event, swim: split, isSplit: true, hasProgression: flat != null }] : []),
                    ])
                    .map(({ event, swim, isSplit, hasProgression }, index) => (
                      <PanelRow
                        key={`${event}-${isSplit ? "split" : "pb"}`}
                        first={index === 0}
                        title={event}
                        subtitle={[isSplit ? "Relay split" : null, swim.date ? formatMonthYear(swim.date) : null]
                          .filter(Boolean)
                          .join(" · ")}
                        right={<Text style={[styles.time, { color: c.text }]}>{swimTime(swim)}</Text>}
                        chevron={hasProgression}
                        onPress={
                          hasProgression
                            ? () => router.push({ pathname: "/roster/progression", params: { id, event, course } })
                            : undefined
                        }
                      />
                    ))}
                </Panel>
              )}
              {bests.some(({ flat, split }) => flat?.meetRef?.unofficial || split?.meetRef?.unofficial) ? (
                <Muted style={styles.footnote}>{UNOFFICIAL_FOOTNOTE}</Muted>
              ) : null}
              {isStaff && seasons.length > 0 ? (
                <View style={styles.seasons}>
                  <AthleteSeasonsPanel
                    seasons={seasons}
                    yearBySeason={yearBySeason}
                    saving={savingYears}
                    onSave={saveYear}
                  />
                  <AthleteCcsIdPanel
                    ccsId={typeof athlete.ccsId === "string" ? athlete.ccsId : null}
                    saving={savingCcsId}
                    onSave={saveCcsId}
                  />
                </View>
              ) : null}
            </View>
          ) : (
          <View>
            {history.length === 0 ? (
              <EmptyPanel>No swims yet.</EmptyPanel>
            ) : (
              <View style={styles.meets}>
                {history.slice(0, historyShown).map((meet) => (
                  <Panel key={meet.key}>
                    <PanelRow
                      first
                      title={meet.name}
                      titleLines={2}
                      subtitle={[meet.date ? formatMonthYear(meet.date) : null, meet.unofficial ? "Intrasquad" : null]
                        .filter(Boolean)
                        .join(" · ")}
                      onPress={meet.meetId ? () => router.push(`/meets/${meet.meetId}`) : undefined}
                    />
                    <View style={[styles.swims, { borderTopColor: c.borderSecondary }]}>
                      {meet.swims.map((swim, index) => (
                        <View key={swim.id ?? `${swim.event}-${swim.timeMs}-${index}`} style={styles.swim}>
                          <Text numberOfLines={1} style={[styles.swimEvent, { color: c.textSecondary }]}>
                            {[swim.event ?? "Event", swim.course === "SCY" ? null : swim.course, swim.relayEvent ? "Relay split" : null]
                              .filter(Boolean)
                              .join(" · ")}
                          </Text>
                          <Text style={[styles.swimTime, { color: c.text }]}>{swimTime(swim)}</Text>
                        </View>
                      ))}
                    </View>
                  </Panel>
                ))}
                {history.length > historyShown ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setHistoryShown((count) => count + HISTORY_PAGE * 2)}
                    style={({ pressed }) => [
                      styles.showMore,
                      { backgroundColor: pressed ? c.bgHover : c.bgContainer, borderColor: c.borderSecondary },
                    ]}
                  >
                    <Text style={[styles.showMoreText, { color: c.accent }]}>
                      {`Show more (${history.length - historyShown} meets)`}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            )}
          </View>
          )}
        </View>
      </AnimatedScrollView>
      {actionsHeader}
      <SheetPresence open={isStaff && logOpen}>
        <LogSwimSheet athleteId={id} onClose={() => setLogOpen(false)} onSaved={load} />
      </SheetPresence>
      {isStaff ? (
        <RemoveSeasonsSheet
          visible={seasonSheetOpen}
          onClose={() => setSeasonSheetOpen(false)}
          name={name}
          seasons={seasons}
          picked={seasonsToRemove}
          onPickedChange={setSeasonsToRemove}
          removing={removingSeasons}
          onRemove={() => void removeSeasons()}
          onDeletePermanently={confirmDeleteAthlete}
        />
      ) : null}
    </Screen>
  )
}

const styles = StyleSheet.create({
  titleRow: { alignItems: "center", flexDirection: "row", gap: spacing.sm, marginTop: spacing.xs },
  titleCopy: { flex: 1, gap: 2, minWidth: 0 },
  badges: { alignItems: "center", flexDirection: "row", gap: 4 },
  meta: { gap: 6, marginTop: spacing.sm },
  sections: { gap: spacing.lg, marginTop: spacing.lg },
  seasons: { marginTop: spacing.lg },
  courseToggle: { marginBottom: spacing.xs },
  time: { fontSize: 17, fontVariant: ["tabular-nums"], fontWeight: "700" },
  footnote: { marginTop: spacing.xs, paddingHorizontal: spacing.xxs },
  meets: { gap: spacing.xs },
  swims: {
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 6,
    paddingHorizontal: spacing.sm,
    paddingVertical: 10,
  },
  swim: { flexDirection: "row", gap: spacing.sm, justifyContent: "space-between" },
  swimEvent: { flex: 1, fontSize: 14 },
  swimTime: { fontSize: 14, fontVariant: ["tabular-nums"], fontWeight: "600" },
  showMore: { alignItems: "center", borderRadius: 14, borderWidth: 1, height: 44, justifyContent: "center" },
  showMoreText: { fontSize: 14, fontWeight: "600" },
})
