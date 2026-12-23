import { useCallback, useMemo, useRef, useState } from "react"
import { Linking, Alert, RefreshControl, StyleSheet, View } from "react-native"
import { useRouter } from "expo-router"
import { useQuery } from "@tanstack/react-query"
import * as Sharing from "expo-sharing"
import { File, Paths } from "expo-file-system"
import {
  athleteDisplayName,
  formatSeasonLabel,
  isStaffRole,
  rosterCsvFilename,
  rosterPdfFilename,
  type AthleteSummary,
} from "@swimbuzz/shared"
import { EmptyState, Screen, SheetPresence } from "@swimbuzz/ui"
import { spacing } from "@swimbuzz/tokens"
import { api, API_URL, getAccessToken } from "../../../src/lib/api"
import { useAuth } from "../../../src/lib/auth"
import { useTabBarScrollPadding } from "../../../src/lib/tab-bar"
import { usePullRefresh } from "../../../src/lib/use-pull-refresh"
import { useGalleryView } from "../../../src/lib/view-preferences"
import { GalleryTile } from "../../../src/components/GalleryTile"
import { GallerySkeleton, PanelSkeleton } from "../../../src/components/ListSkeletons"
import {
  AnimatedFlatList,
  CollapsingTabHeader,
  useCollapsingHeader,
} from "../../../src/components/CollapsingTabHeader"
import { useRailPosition, JumpRail, jumpLetter, letterRailItems } from "../../../src/components/JumpRail"
import { StaffBadge } from "../../../src/components/StaffBadge"
import { AthleteStatusRowIcons } from "../../../src/components/AthleteStatusIcons"
import { GroupLabel, PanelRow } from "../../../src/components/Panel"
import { SearchField } from "../../../src/components/SearchField"
import { HeaderMenu, LongPressMenu, type MenuSection } from "../../../src/components/HeaderMenu"
import { LogSwimSheet } from "../../../src/components/LogSwimSheet"
import { useAthleteActions } from "../../../src/lib/item-actions"
import { FilterPill } from "../../../src/components/SheetOptions"
import { TabToolbar, ToolbarButton } from "../../../src/components/TabToolbar"
import { TextToggle } from "../../../src/components/TextToggle"
import { UserAvatar } from "../../../src/components/UserAvatar"

type GenderFilter = "ALL" | "M" | "F"

const GENDERS = [
  { value: "ALL", label: "All" },
  { value: "F", label: "Women" },
  { value: "M", label: "Men" },
] as const

/** The season picker's "All seasons" (a season itself is never empty). */
const ALL_SEASONS = ""

type ExportFormat = "pdf" | "csv"

const EXPORT_TYPES: Record<ExportFormat, { mimeType: string; UTI: string; label: string }> = {
  pdf: { mimeType: "application/pdf", UTI: "com.adobe.pdf", label: "PDF" },
  csv: { mimeType: "text/csv", UTI: "public.comma-separated-values-text", label: "CSV" },
}

/**
 * The roster as the tab shows it (season, gender, search), built by the API as a PDF or CSV (like
 * the web's Download PDF / Download CSV), ready for the share sheet. No season = every season.
 */
async function rosterExportFile(
  format: ExportFormat,
  params: { season: string | null; gender: GenderFilter; query: string }
) {
  const sp = new URLSearchParams()
  if (params.season) sp.set("season", params.season)
  if (params.gender !== "ALL") sp.set("gender", params.gender)
  if (params.query.trim()) sp.set("q", params.query.trim())
  const token = await getAccessToken()
  const res = await fetch(`${API_URL}/api/roster/${format}?${sp.toString()}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  })
  if (!res.ok) throw new Error(`Could not create ${EXPORT_TYPES[format].label}`)
  const bytes = new Uint8Array(await res.arrayBuffer())
  const filename = format === "pdf" ? rosterPdfFilename(params.season) : rosterCsvFilename(params.season)
  const file = new File(Paths.cache, filename)
  if (file.exists) file.delete()
  await file.write(bytes)
  return file
}

export default function RosterScreen() {
  const router = useRouter()
  const { user } = useAuth()
  const isStaff = !!user && isStaffRole(user.role)
  const [galleryView, setGalleryView] = useGalleryView("roster")
  const tabBarPad = useTabBarScrollPadding()
  const railPosition = useRailPosition()
  /** Set below, once the rows' places are known. */
  const trackLetter = useRef((_offset: number) => {})
  const collapse = useCollapsingHeader({
    onScroll: ({ nativeEvent }) => trackLetter.current(nativeEvent.contentOffset.y),
  })
  const gallery = galleryView === "gallery"
  const [seasonState, setSeasonState] = useState<string | null>(null)
  const [gender, setGender] = useState<GenderFilter>("ALL")
  const [query, setQuery] = useState("")
  const [syncing, setSyncing] = useState(false)
  const athleteActions = useAthleteActions()
  /** The athlete a swim is being logged for, from their long-press menu. */
  const [loggingFor, setLoggingFor] = useState<string | null>(null)
  const [shareBusy, setShareBusy] = useState<ExportFormat | null>(null)

  const {
    data: athletes = NO_ATHLETES,
    isPending,
    error,
    refetch: refetchAthletes,
  } = useQuery({ queryKey: ["athletes"], queryFn: () => api.listAthletes() })

  const { data: seasonList = NO_SEASONS, refetch: refetchSeasons } = useQuery({
    queryKey: ["seasons"],
    queryFn: () => api.listSeasons(),
  })

  const seasons = useMemo(() => {
    const fromAthletes = Array.from(
      new Set(athletes.flatMap((a) => a.seasons ?? []).filter(Boolean))
    ).sort((a, b) => b.localeCompare(a))
    return seasonList.length > 0
      ? Array.from(new Set([...seasonList, ...fromAthletes])).sort((a, b) =>
          b.localeCompare(a)
        )
      : fromAthletes
  }, [athletes, seasonList])

  const season = seasonState && seasons.includes(seasonState) ? seasonState : null
  const load = useCallback(
    () => Promise.all([refetchAthletes(), refetchSeasons()]),
    [refetchAthletes, refetchSeasons]
  )
  const pull = usePullRefresh(load)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return athletes.filter((athlete) => {
      if (gender !== "ALL" && athlete.gender !== gender) return false
      if (season && !(athlete.seasons ?? []).includes(season)) return false
      if (q) {
        // athleteDisplayName includes the preferred name, so this searches both.
        if (!athleteDisplayName(athlete).toLowerCase().includes(q)) return false
      }
      return true
    })
  }, [athletes, gender, query, season])

  // The letter rail (list view). Every row is the same height, so once one row and the block above
  // the list are measured, any row's place is known without the rows before it being drawn.
  const listRef = useRef<{ scrollToOffset: (to: { offset: number; animated?: boolean }) => void } | null>(null)
  const [topHeight, setTopHeight] = useState<number | null>(null)
  const [rowHeight, setRowHeight] = useState<number | null>(null)
  const firstByLetter = useMemo(() => {
    const first = new Map<string, number>()
    filtered.forEach((athlete, index) => {
      const letter = jumpLetter(athlete.lastName)
      if (!first.has(letter)) first.set(letter, index)
    })
    return first
  }, [filtered])
  const railItems = useMemo(() => letterRailItems(new Set(firstByLetter.keys())), [firstByLetter])
  const rowsMeasured = !gallery && topHeight != null && rowHeight != null

  function jumpToLetter(letter: string, animated: boolean) {
    const index = firstByLetter.get(letter)
    if (index == null || topHeight == null || rowHeight == null) return
    listRef.current?.scrollToOffset({
      // Just below the floating header.
      offset: Math.max(collapse.restOffset, topHeight + rowHeight * index - collapse.progressViewOffset),
      animated,
    })
  }

  trackLetter.current = (offset) => {
    if (topHeight == null || rowHeight == null) return
    const index = Math.floor((offset + collapse.progressViewOffset - collapse.paddingTop - topHeight) / rowHeight + 0.5)
    railPosition.set(index < 0 || !filtered[index] ? null : jumpLetter(filtered[index].lastName))
  }

  async function syncSeasonTimes() {
    if (!season) {
      Alert.alert("Pick a season", "Choose a season next to the gender filter, then sync its times.")
      return
    }
    const ids = filtered.map((a) => a.id).filter(Boolean)
    if (ids.length === 0) {
      Alert.alert("No athletes", "No athletes match the current filters.")
      return
    }
    setSyncing(true)
    try {
      const result = (await api.syncTimes({
        season,
        athleteIds: ids,
        gender: gender === "ALL" ? "all" : gender,
      })) as { message?: string; athletesSynced?: number; imported?: number }
      Alert.alert(
        "Sync finished",
        result.message ??
          `Synced ${result.athletesSynced ?? 0} athletes · ${result.imported ?? 0} new swims`
      )
      await load()
    } catch (err) {
      Alert.alert(
        "Sync failed",
        err instanceof Error ? err.message : "Something went wrong"
      )
    } finally {
      setSyncing(false)
    }
  }

  async function shareExport(format: ExportFormat) {
    const type = EXPORT_TYPES[format]
    setShareBusy(format)
    try {
      const file = await rosterExportFile(format, { season, gender, query })
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert("Sharing unavailable", "This device can't open the share sheet.")
        return
      }
      await Sharing.shareAsync(file.uri, { mimeType: type.mimeType, UTI: type.UTI })
    } catch (err) {
      Alert.alert(`Could not share ${type.label}`, err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setShareBusy(null)
    }
  }

  function goTo(path: "/roster/clearance" | "/roster/import-sheet") {
    router.push(
      path === "/roster/clearance" && season ? `${path}?season=${encodeURIComponent(season)}` : path
    )
  }

  function subtitleFor(athlete: AthleteSummary) {
    const word = athlete.gender === "F" ? "Women" : "Men"
    // With one season picked, naming it on every row says nothing.
    const latest = season ? null : athlete.seasons?.[0]
    return latest ? `${word} · ${formatSeasonLabel(latest)}` : word
  }

  const showsStatus = (athlete: AthleteSummary) => isStaff || (!!user && athlete.userId === user.id)
  const avatarFor = (athlete: AthleteSummary) => (
    <UserAvatar
      image={athlete.user?.image}
      name={`${athlete.preferredName || athlete.firstName} ${athlete.lastName}`}
      size={36}
    />
  )

  /** Long-pressing an athlete. */
  function menuFor(athlete: AthleteSummary): MenuSection[] {
    const name = athleteDisplayName(athlete)
    return [
      {
        items: [
          ...(isStaff
            ? [{ label: "Log swim", symbol: "stopwatch", onPress: () => setLoggingFor(athlete.id) }]
            : []),
          ...(showsStatus(athlete)
            ? [
                {
                  label: "Request import",
                  symbol: "square.and.arrow.down",
                  onPress: () => void athleteActions.requestImport(athlete.id),
                },
              ]
            : []),
          ...(athlete.swimCloudIds.length > 0
            ? [
                {
                  label: "Open SwimCloud",
                  symbol: "arrow.up.right.square",
                  onPress: () =>
                    void Linking.openURL(`https://www.swimcloud.com/swimmer/${athlete.swimCloudIds[0]}/`),
                },
              ]
            : []),
        ],
      },
      {
        items: isStaff
          ? [
              // With one season showing, someone on others too can come off just this one.
              ...(season && athlete.seasons.length > 1
                ? [
                    {
                      label: `Remove from ${formatSeasonLabel(season)}`,
                      symbol: "person.badge.minus",
                      destructive: true,
                      onPress: () =>
                        athleteActions.confirmRemoveFromSeason(athlete, name, season, formatSeasonLabel(season)),
                    },
                  ]
                : []),
              {
                label: "Delete athlete",
                symbol: "trash",
                destructive: true,
                onPress: () => athleteActions.confirmDelete(athlete.id, athlete.seasons.length),
              },
            ]
          : [],
      },
    ]
  }

  const settingsMenu = (
    <HeaderMenu
      label="Roster options"
      busy={syncing || shareBusy !== null}
      sections={[
        {
          items: [
            {
              label: "List",
              symbol: "list.bullet",
              selected: !gallery,
              onPress: () => setGalleryView("list"),
            },
            {
              label: "Gallery",
              symbol: "square.grid.2x2",
              selected: gallery,
              onPress: () => setGalleryView("gallery"),
            },
          ],
        },
        {
          items: isStaff
            ? [
                {
                  label: "Physical & concussion clearance",
                  symbol: "stethoscope",
                  onPress: () => goTo("/roster/clearance"),
                },
                {
                  label: "Import from Google Sheets",
                  symbol: "tablecells",
                  onPress: () => goTo("/roster/import-sheet"),
                },
                {
                  label: "Sync SwimCloud times",
                  symbol: "stopwatch",
                  hint: syncing
                    ? "Syncing…"
                    : season
                      ? `${formatSeasonLabel(season)} · ${filtered.length} shown`
                      : "Pick a season first",
                  disabled: syncing,
                  onPress: () => void syncSeasonTimes(),
                },
              ]
            : [],
        },
        {
          items: (["pdf", "csv"] as const).map((format) => ({
            label: `Share ${EXPORT_TYPES[format].label}`,
            symbol: format === "pdf" ? "doc.text" : "tablecells",
            disabled: shareBusy !== null,
            onPress: () => void shareExport(format),
          })),
        },
      ]}
    />
  )

  return (
    <Screen style={styles.screen}>
      <AnimatedFlatList
        {...collapse.scrollProps}
        ref={listRef as never}
        key={gallery ? "gallery" : "list"}
        getItemLayout={
          rowsMeasured
            ? (_: unknown, index: number) => ({
                index,
                length: rowHeight,
                offset: collapse.paddingTop + topHeight + rowHeight * index,
              })
            : undefined
        }
        data={isPending ? NO_ATHLETES : filtered}
        keyExtractor={(item: AthleteSummary) => item.id}
        numColumns={gallery ? 2 : 1}
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: tabBarPad, paddingTop: collapse.paddingTop }}
        columnWrapperStyle={gallery ? styles.tileRow : undefined}
        refreshControl={<RefreshControl {...pull} progressViewOffset={collapse.progressViewOffset} />}
        ListHeaderComponent={
          <View onLayout={(e) => setTopHeight(e.nativeEvent.layout.height)}>
            <TabToolbar>
              <SearchField value={query} onChange={setQuery} placeholder="Search roster" />
            </TabToolbar>
            <View style={styles.filters}>
              <TextToggle options={GENDERS} value={gender} onChange={setGender} style={styles.gender} />
              {seasons.length > 0 ? (
                <FilterPill
                  label={season ? formatSeasonLabel(season) : "All seasons"}
                  accessibilityLabel={`Season: ${season ? formatSeasonLabel(season) : "all"}`}
                  active={season != null}
                  options={[
                    { value: ALL_SEASONS, label: "All seasons" },
                    ...seasons.map((s) => ({ value: s, label: formatSeasonLabel(s) })),
                  ]}
                  value={season ?? ALL_SEASONS}
                  onPick={(value) => setSeasonState(value || null)}
                />
              ) : null}
            </View>
            {!isPending && filtered.length > 0 ? (
              <GroupLabel>{`${filtered.length} ${filtered.length === 1 ? "athlete" : "athletes"}`}</GroupLabel>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          isPending ? (
            gallery ? <GallerySkeleton /> : <PanelSkeleton rows={9} />
          ) : (
            <EmptyState
              title={
                error ? "Could not load roster" : athletes.length === 0 ? "No athletes" : "No matching athletes"
              }
              body={error instanceof Error ? error.message : undefined}
            />
          )
        }
        renderItem={({ item, index }: { item: AthleteSummary; index: number }) =>
          gallery ? (
            <>
              <LongPressMenu sections={menuFor(item)} style={styles.tile}>
                <GalleryTile
                  icon={avatarFor(item)}
                  title={athleteDisplayName(item)}
                  titleAdornment={<NameAdornment athlete={item} showStatus={showsStatus(item)} />}
                  subtitle={subtitleFor(item)}
                  onPress={() => router.push(`/roster/${item.id}`)}
                />
              </LongPressMenu>
              {/* An odd last tile keeps half the width. */}
              {index === filtered.length - 1 && index % 2 === 0 ? <View style={styles.tileSpacer} /> : null}
            </>
          ) : (
            <View
              // Any row but the first and last, which also carry the panel's outer border.
              onLayout={
                index === 1 && filtered.length > 2 ? (e) => setRowHeight(e.nativeEvent.layout.height) : undefined
              }
            >
              <LongPressMenu sections={menuFor(item)}>
                <PanelRow
                  edge={{ first: index === 0, last: index === filtered.length - 1 }}
                  left={avatarFor(item)}
                  title={athleteDisplayName(item)}
                  titleAdornment={
                    item.user?.staffTitle ? <StaffBadge title={item.user.staffTitle} /> : undefined
                  }
                  subtitle={subtitleFor(item)}
                  right={
                    showsStatus(item) ? (
                      <AthleteStatusRowIcons
                        clearance={item.clearance}
                        swimCloudIds={item.swimCloudIds}
                        timesSyncedAt={item.timesSyncedAt ?? null}
                      />
                    ) : undefined
                  }
                  chevron
                  onPress={() => router.push(`/roster/${item.id}`)}
                />
              </LongPressMenu>
            </View>
          )
        }
      />
      {rowsMeasured && !isPending ? (
        <JumpRail label="Jump to letter" items={railItems} position={railPosition} onJump={jumpToLetter} />
      ) : null}
      <CollapsingTabHeader
        title="Roster"
        header={collapse.header}
        leftAction={isStaff ? settingsMenu : undefined}
        rightAction={isStaff ? undefined : settingsMenu}
        rightPrimary={
          isStaff ? (
            <ToolbarButton
              icon="plus"
              label="Add athlete"
              variant="headerPrimary"
              onPress={() => router.push("/roster/new")}
            />
          ) : undefined
        }
      />
      <SheetPresence open={loggingFor !== null}>
        {loggingFor ? (
          <LogSwimSheet athleteId={loggingFor} onClose={() => setLoggingFor(null)} onSaved={refetchAthletes} />
        ) : null}
      </SheetPresence>
    </Screen>
  )
}

const NO_ATHLETES: AthleteSummary[] = []
const NO_SEASONS: string[] = []

const styles = StyleSheet.create({
  // Tab home screen: the floating header and tab bar inset the content.
  screen: { paddingBottom: 0, paddingTop: 0 },
  filters: { alignItems: "center", flexDirection: "row", gap: spacing.xs, marginBottom: spacing.md },
  gender: { flex: 1, minWidth: 0 },
  tileRow: { marginHorizontal: -spacing.xxs },
  tile: { flex: 1 },
  tileSpacer: { flex: 1, marginHorizontal: spacing.xxs },
})

/** Staff badge, then — for staff, or on your own row — physical / concussion test / SwimCloud times status icons. */
function NameAdornment({ athlete, showStatus }: { athlete: AthleteSummary; showStatus: boolean }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      {athlete.user?.staffTitle ? <StaffBadge title={athlete.user.staffTitle} /> : null}
      {showStatus ? (
        <AthleteStatusRowIcons
          clearance={athlete.clearance}
          swimCloudIds={athlete.swimCloudIds}
          timesSyncedAt={athlete.timesSyncedAt ?? null}
        />
      ) : null}
    </View>
  )
}
