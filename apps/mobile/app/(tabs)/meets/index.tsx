import { useCallback, useMemo, useState } from "react"
import { RefreshControl, StyleSheet, Text, View } from "react-native"
import { useRouter } from "expo-router"
import { useQuery } from "@tanstack/react-query"
import type { MeetSummary } from "@swimbuzz/shared"
import {
  formatFullDate,
  formatMeetDateRange,
  formatSeasonLabel,
  isStaffRole,
  localDayKey,
  meetHasEnded,
  zonedDayKey,
} from "@swimbuzz/shared"
import { EmptyState, Screen, usePalette, withAlpha } from "@swimbuzz/ui"
import { spacing } from "@swimbuzz/tokens"
import { api } from "../../../src/lib/api"
import { useAuth } from "../../../src/lib/auth"
import { useTabBarScrollPadding } from "../../../src/lib/tab-bar"
import { usePullRefresh } from "../../../src/lib/use-pull-refresh"
import { useGalleryView } from "../../../src/lib/view-preferences"
import { GalleryTile } from "../../../src/components/GalleryTile"
import { GallerySkeleton, PanelSkeleton } from "../../../src/components/ListSkeletons"
import { MeetIcon } from "../../../src/components/MeetIcon"
import { GroupLabel, PanelRow } from "../../../src/components/Panel"
import { RelativeDateText } from "../../../src/components/RelativeDateText"
import { DeletedItemsList } from "../../../src/components/DeletedItemsList"
import { SearchField } from "../../../src/components/SearchField"
import { HeaderMenu, LongPressMenu, type MenuSection } from "../../../src/components/HeaderMenu"
import { useMeetActions } from "../../../src/lib/item-actions"
import { TabToolbar, ToolbarButton } from "../../../src/components/TabToolbar"
import {
  AnimatedFlatList,
  CollapsingTabHeader,
  useCollapsingHeader,
} from "../../../src/components/CollapsingTabHeader"

export default function MeetsScreen() {
  const router = useRouter()
  const { user } = useAuth()
  const isStaff = !!user && isStaffRole(user.role)
  const [galleryView, setGalleryView] = useGalleryView("meets")
  const tabBarPad = useTabBarScrollPadding()
  const collapse = useCollapsingHeader()
  const gallery = galleryView === "gallery"
  const [query, setQuery] = useState("")
  const [trash, setTrash] = useState(false)
  const showTrash = trash && isStaff

  const {
    data: meets = NO_MEETS,
    isPending,
    error,
    refetch,
  } = useQuery({ queryKey: ["meets"], queryFn: () => api.listMeets() })
  const load = useCallback(() => refetch(), [refetch])
  const pull = usePullRefresh(load)

  // Meets still to come lead, soonest first; then the rest, newest season first. Search covers every
  // season, as on the web. In gallery view each row holds two tiles so a heading spans the width.
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const shown = q ? meets.filter((meet) => meet.name.toLowerCase().includes(q)) : meets
    const upcoming = shown
      .filter((meet) => !meetHasEnded(meet))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    const bySeason = new Map<string, MeetSummary[]>()
    for (const meet of shown) {
      if (!meetHasEnded(meet)) continue
      const key = meet.season || ""
      const group = bySeason.get(key)
      if (group) group.push(meet)
      else bySeason.set(key, [meet])
    }
    const seasons = Array.from(bySeason.keys()).sort((a, b) => (!a ? 1 : !b ? -1 : b.localeCompare(a)))
    const groups = [
      ...(upcoming.length ? [{ key: "upcoming", label: "Upcoming", meets: upcoming }] : []),
      ...seasons.map((key) => ({
        key: `season-${key}`,
        label: key ? formatSeasonLabel(key) : "Other",
        meets: bySeason.get(key) ?? [],
      })),
    ]
    const perRow = gallery ? 2 : 1
    const out: MeetListRow[] = []
    for (const group of groups) {
      out.push({ kind: "header", key: group.key, label: group.label })
      for (let i = 0; i < group.meets.length; i += perRow) {
        const slice = group.meets.slice(i, i + perRow)
        out.push({
          kind: "meets",
          key: slice.map((meet) => meet.id).join("+"),
          meets: slice,
          upcoming: group.key === "upcoming",
          edge: { first: i === 0, last: i + perRow >= group.meets.length },
        })
      }
    }
    return out
  }, [meets, query, gallery])

  function pickView(view: "list" | "gallery") {
    setTrash(false)
    setGalleryView(view)
  }

  const settingsMenu = (
    <HeaderMenu
      label="View settings"
      active={showTrash}
      sections={[
        {
          items: [
            { label: "List", symbol: "list.bullet", selected: !showTrash && !gallery, onPress: () => pickView("list") },
            {
              label: "Gallery",
              symbol: "square.grid.2x2",
              selected: !showTrash && gallery,
              onPress: () => pickView("gallery"),
            },
            ...(isStaff
              ? [{ label: "Trash", symbol: "trash", selected: showTrash, onPress: () => setTrash(true) }]
              : []),
          ],
        },
      ]}
    />
  )
  const pageHeader = (
    <CollapsingTabHeader
      title="Meets"
      header={collapse.header}
      leftAction={isStaff ? settingsMenu : undefined}
      rightAction={isStaff ? undefined : settingsMenu}
      rightPrimary={
        isStaff ? (
          <ToolbarButton
            icon="plus"
            label="New meet"
            variant="headerPrimary"
            onPress={() => router.push("/meets/new")}
          />
        ) : undefined
      }
    />
  )

  const toolbar = (
    <TabToolbar>
      <SearchField value={query} onChange={setQuery} placeholder={showTrash ? "Search Trash" : "Search meets"} />
    </TabToolbar>
  )

  if (showTrash) {
    return (
      <Screen style={styles.screen}>
        <DeletedItemsList
          kind="meet"
          tabBarPad={tabBarPad}
          query={query}
          collapse={collapse}
          header={
            <>
              {toolbar}
              <GroupLabel>Trash</GroupLabel>
            </>
          }
        />
        {pageHeader}
      </Screen>
    )
  }

  return (
    <Screen style={styles.screen}>
      <AnimatedFlatList
        {...collapse.scrollProps}
        key={gallery ? "gallery" : "list"}
        data={isPending ? [] : rows}
        keyExtractor={(row: MeetListRow) => row.key}
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: tabBarPad, paddingTop: collapse.paddingTop }}
        refreshControl={<RefreshControl {...pull} progressViewOffset={collapse.progressViewOffset} />}
        ListHeaderComponent={toolbar}
        ListEmptyComponent={
          isPending ? (
            gallery ? <GallerySkeleton /> : <PanelSkeleton rows={8} />
          ) : (
            <EmptyState
              title={error ? "Could not load meets" : meets.length === 0 ? "No meets yet" : "No matching meets"}
              body={error instanceof Error ? error.message : undefined}
            />
          )
        }
        renderItem={({ item: row, index }: { item: MeetListRow; index: number }) => {
          if (row.kind === "header") {
            return <GroupLabel style={index === 0 ? undefined : styles.laterGroup}>{row.label}</GroupLabel>
          }
          if (!gallery) return <MeetRow meet={row.meets[0]} upcoming={row.upcoming} edge={row.edge} />
          return (
            <View style={styles.tileRow}>
              {row.meets.map((meet) => (
                <MeetTile key={meet.id} meet={meet} />
              ))}
              {/* An odd last tile keeps half the width instead of stretching across the row. */}
              {row.meets.length === 1 ? <View style={styles.tileSpacer} /> : null}
            </View>
          )
        }}
      />
      {pageHeader}
    </Screen>
  )
}

const NO_MEETS: MeetSummary[] = []

type MeetListRow =
  | { kind: "header"; key: string; label: string }
  | {
      kind: "meets"
      key: string
      meets: MeetSummary[]
      upcoming: boolean
      edge: { first: boolean; last: boolean }
    }

/** The meet's date. Only a single-day meet can read "Today": a relative label would drop a range's end. */
function MeetDate({ meet, fontSize }: { meet: MeetSummary; fontSize: number }) {
  const c = usePalette()
  const style = { color: c.textTertiary, fontSize, lineHeight: fontSize + 5 }
  const singleDay =
    !meet.endsAt || zonedDayKey(meet.startsAt, meet.timeZone) === zonedDayKey(meet.endsAt, meet.timeZone)
  if (!singleDay) return <Text style={style}>{formatMeetDateRange(meet.startsAt, meet.endsAt, meet.timeZone)}</Text>
  return (
    <RelativeDateText
      value={meet.startsAt}
      kind="event"
      timeZone={meet.timeZone}
      absolute={formatFullDate(meet.startsAt, meet.timeZone)}
      style={style}
      plain
    />
  )
}

/** "39 days", "Tomorrow", or "Now" once it has started. */
function countdownLabel(meet: MeetSummary): string {
  const day = (key: string) => Date.parse(`${key}T00:00:00Z`)
  const days = Math.round((day(zonedDayKey(meet.startsAt, meet.timeZone)) - day(localDayKey(new Date()))) / 86_400_000)
  if (days < 0) return "Now"
  if (days === 0) return "Today"
  return days === 1 ? "Tomorrow" : `${days} days`
}

/** Long-pressing a meet. */
function useMeetMenu(meet: MeetSummary): MenuSection[] {
  const router = useRouter()
  const { user } = useAuth()
  const { confirmDelete } = useMeetActions()
  if (!user || !isStaffRole(user.role)) return []
  return [
    {
      items: [
        {
          label: "Edit",
          symbol: "pencil",
          onPress: () => router.push({ pathname: "/meets/edit", params: { id: meet.id } }),
        },
      ],
    },
    {
      items: [
        { label: "Move to Trash", symbol: "trash", destructive: true, onPress: () => confirmDelete(meet.id) },
      ],
    },
  ]
}

function MeetRow({
  meet,
  upcoming,
  edge,
}: {
  meet: MeetSummary
  upcoming: boolean
  edge: { first: boolean; last: boolean }
}) {
  const router = useRouter()
  const c = usePalette()
  const menu = useMeetMenu(meet)
  return (
    <LongPressMenu sections={menu}>
      <PanelRow
        edge={edge}
        left={<MeetIcon url={meet.iconUrl} size={40} />}
        title={meet.name}
        titleLines={2}
        subtitleSegments={[<MeetDate key="date" meet={meet} fontSize={13} />]}
        note={meet.location}
        right={
          upcoming ? (
            <Text
              style={[
                styles.countdown,
                { backgroundColor: c.primaryBg, borderColor: withAlpha(c.primary, 0.3), color: c.accent },
              ]}
            >
              {countdownLabel(meet)}
            </Text>
          ) : undefined
        }
        chevron={!upcoming}
        onPress={() => router.push(`/meets/${meet.id}`)}
      />
    </LongPressMenu>
  )
}

function MeetTile({ meet }: { meet: MeetSummary }) {
  const router = useRouter()
  const menu = useMeetMenu(meet)
  return (
    <LongPressMenu sections={menu} style={styles.tile}>
      <GalleryTile
        icon={<MeetIcon url={meet.iconUrl} size={44} />}
        title={meet.name}
        subtitleSegments={[<MeetDate key="date" meet={meet} fontSize={12} />, meet.location]}
        onPress={() => router.push(`/meets/${meet.id}`)}
      />
    </LongPressMenu>
  )
}

const styles = StyleSheet.create({
  // Tab home screens: the floating header and tab bar inset the content.
  screen: { paddingBottom: 0, paddingTop: 0 },
  laterGroup: { marginTop: spacing.lg },
  tileRow: { flexDirection: "row", marginHorizontal: -spacing.xxs },
  tile: { flex: 1 },
  tileSpacer: { flex: 1, marginHorizontal: spacing.xxs },
  countdown: {
    borderRadius: 999,
    borderWidth: 1,
    fontSize: 12,
    fontVariant: ["tabular-nums"],
    fontWeight: "600",
    overflow: "hidden",
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
})
