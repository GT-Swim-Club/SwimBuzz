import { useMemo, useState } from "react"
import {
  Pressable,
  RefreshControl,
  Text,
  View,
} from "react-native"
import { useRouter } from "expo-router"
import { useQuery } from "@tanstack/react-query"
import type { MeetSummary } from "@swimbuzz/shared"
import { formatFullDate, formatMeetDateRange, formatSeasonLabel, isStaffRole, zonedDayKey } from "@swimbuzz/shared"
import {
  Button,
  CardSkeleton,
  EmptyState,
  FlatList,
  ListRow,
  ListRowSkeleton,
  Screen,
  SectionHeader,
  TextField,
  usePalette,
} from "@swimbuzz/ui"
import { radii, spacing } from "@swimbuzz/tokens"
import { api } from "../../../src/lib/api"
import { useAuth } from "../../../src/lib/auth"
import { useTabBarScrollPadding } from "../../../src/lib/tab-bar"
import { GalleryTile } from "../../../src/components/GalleryTile"
import { RelativeDateText } from "../../../src/components/RelativeDateText"
import { DeletedItemsList } from "../../../src/components/DeletedItemsList"
import { Icon } from "../../../src/components/Icon"
import { useGalleryView } from "../../../src/lib/view-preferences"
import { GalleryViewToggle } from "../../../src/components/GalleryViewToggle"

export default function MeetsScreen() {
  const router = useRouter()
  const { user } = useAuth()
  const isStaff = !!user && isStaffRole(user.role)
  const [galleryView, setGalleryView] = useGalleryView("meets")
  const c = usePalette()
  const tabBarPad = useTabBarScrollPadding()
  const gallery = galleryView === "gallery"
  const [query, setQuery] = useState("")
  const [showDeleted, setShowDeleted] = useState(false)

  const {
    data: meets = [],
    isPending,
    isFetching: meetsFetching,
    error,
    refetch: refetchMeets,
  } = useQuery({ queryKey: ["meets"], queryFn: () => api.listMeets() })

  const isFetching = meetsFetching
  const onRefresh = () => {
    void refetchMeets()
  }

  // Search covers every season, as on the web; the list reads newest season first, one heading per
  // season. In gallery view each row holds two tiles so a heading always spans the full width.
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const bySeason = new Map<string, MeetSummary[]>()
    for (const meet of meets) {
      if (q && !meet.name.toLowerCase().includes(q)) continue
      const key = meet.season || ""
      const group = bySeason.get(key)
      if (group) group.push(meet)
      else bySeason.set(key, [meet])
    }
    const seasonKeys = Array.from(bySeason.keys()).sort((a, b) => {
      if (!a) return 1
      if (!b) return -1
      return b.localeCompare(a)
    })
    const perRow = gallery ? 2 : 1
    const out: MeetListRow[] = []
    for (const key of seasonKeys) {
      const group = bySeason.get(key) ?? []
      out.push({ kind: "header", key: `season-${key}`, label: key ? formatSeasonLabel(key) : "Other" })
      for (let i = 0; i < group.length; i += perRow) {
        const slice = group.slice(i, i + perRow)
        out.push({ kind: "meets", key: slice.map((m) => m.id).join("+"), meets: slice })
      }
    }
    return out
  }, [meets, query, gallery])

  if (showDeleted && isStaff) {
    return (
      <Screen style={{ paddingBottom: 0 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, marginBottom: spacing.sm }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to meets"
            onPress={() => setShowDeleted(false)}
            hitSlop={8}
            style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
          >
            <Icon name="chevronLeft" size={18} color={c.text} />
            <Text style={{ color: c.text, fontSize: 15, fontWeight: "600" }}>Trash</Text>
          </Pressable>
        </View>
        <DeletedItemsList kind="meet" tabBarPad={tabBarPad} />
      </Screen>
    )
  }

  return (
    <Screen style={{ paddingBottom: 0 }}>
      {isStaff ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, marginBottom: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Button label="New meet" onPress={() => router.push("/meets/new")} />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Trash"
            onPress={() => setShowDeleted(true)}
            hitSlop={8}
            style={{
              alignItems: "center",
              borderColor: c.border,
              borderRadius: radii.lg,
              borderWidth: 1,
              height: 44,
              justifyContent: "center",
              width: 44,
            }}
          >
            <Icon name="trash" size={18} color={c.textSecondary} />
          </Pressable>
        </View>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <TextField
            label="Search"
            placeholder="Search meets by name"
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="while-editing"
          />
        </View>
        <View style={{ height: 44, justifyContent: "center", marginBottom: spacing.sm }}>
          <GalleryViewToggle value={galleryView} onChange={setGalleryView} />
        </View>
      </View>
      {isPending ? (
        gallery ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
            {[...Array(6)].map((_, i) => (
              <View key={i} style={{ width: "47%" }}>
                <CardSkeleton />
              </View>
            ))}
          </View>
        ) : (
          <View style={{ gap: spacing.sm }}>
            {[...Array(6)].map((_, i) => (
              <ListRowSkeleton key={i} />
            ))}
          </View>
        )
      ) : (
        <FlatList
          key={gallery ? "gallery" : "list"}
          data={rows}
          keyExtractor={(row) => row.key}
          contentContainerStyle={{ paddingBottom: tabBarPad }}
          refreshControl={
            <RefreshControl refreshing={isFetching} onRefresh={onRefresh} />
          }
          ListEmptyComponent={
            <EmptyState
              title={
                error
                  ? "Could not load meets"
                  : meets.length === 0
                    ? "No meets yet"
                    : "No matching meets"
              }
              body={error instanceof Error ? error.message : undefined}
            />
          }
          renderItem={({ item: row, index }) => {
            if (row.kind === "header") {
              return (
                <View style={{ marginTop: index === 0 ? 0 : spacing.md }}>
                  <SectionHeader title={row.label} />
                </View>
              )
            }
            if (!gallery) return <MeetRow meet={row.meets[0]} gallery={false} />
            return (
              <View style={{ flexDirection: "row" }}>
                {row.meets.map((meet) => (
                  <MeetRow key={meet.id} meet={meet} gallery />
                ))}
                {/* An odd last tile keeps half the width instead of stretching across the row. */}
                {row.meets.length === 1 ? <View style={{ flex: 1, marginHorizontal: spacing.xxs }} /> : null}
              </View>
            )
          }}
        />
      )}
    </Screen>
  )
}

type MeetListRow =
  | { kind: "header"; key: string; label: string }
  | { kind: "meets"; key: string; meets: MeetSummary[] }

function MeetRow({ meet: item, gallery }: { meet: MeetSummary; gallery: boolean }) {
  const router = useRouter()
  const c = usePalette()
  const absoluteRange = formatMeetDateRange(item.startsAt, item.endsAt, item.timeZone)
  // Only a single-day meet collapses to "Today" — a multi-day range always
  // stays absolute, since a relative label would silently drop the end date.
  const singleDay =
    !item.endsAt || zonedDayKey(item.startsAt, item.timeZone) === zonedDayKey(item.endsAt, item.timeZone)
  const dateSegment = (style: { fontSize: number; color: string }) =>
    singleDay ? (
      <RelativeDateText
        value={item.startsAt}
        kind="event"
        timeZone={item.timeZone}
        absolute={formatFullDate(item.startsAt, item.timeZone)}
        style={style}
      />
    ) : (
      absoluteRange
    )
  return gallery ? (
    <GalleryTile
      title={item.name}
      subtitleSegments={[dateSegment({ fontSize: 12, color: c.textSecondary }), item.location, item.course]}
      onPress={() => router.push(`/meets/${item.id}`)}
    />
  ) : (
    <ListRow
      title={item.name}
      subtitleSegments={[dateSegment({ fontSize: 13, color: c.textSecondary }), item.location, item.course]}
      onPress={() => router.push(`/meets/${item.id}`)}
    />
  )
}
