import { useCallback, useMemo } from "react"
import { Linking, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native"
import { useFocusEffect, useRouter } from "expo-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  formatClockTime,
  formatFullDate,
  getViewerTimeZone,
  localDayKey,
  relativeDayLabel,
  type NotificationItem,
} from "@swimbuzz/shared"
import { EmptyState, Screen, usePalette } from "@swimbuzz/ui"
import { spacing } from "@swimbuzz/tokens"
import { api } from "../../src/lib/api"
import { AnimatedFlatList, CollapsingTabHeader, useCollapsingHeader } from "../../src/components/CollapsingTabHeader"
import { PanelSkeleton } from "../../src/components/ListSkeletons"
import { GroupLabel, PanelRow } from "../../src/components/Panel"
import { useTabBarScrollPadding } from "../../src/lib/tab-bar"
import { usePullRefresh } from "../../src/lib/use-pull-refresh"
import { isExternalUrl, resolveAppHref } from "../../src/lib/href"

type NotificationsData = { notifications: NotificationItem[] }

export default function NotificationsScreen() {
  const router = useRouter()
  const c = usePalette()
  const tabBarPad = useTabBarScrollPadding()
  const collapse = useCollapsingHeader()
  const queryClient = useQueryClient()

  // Shared ["notifications"] key with the bell's badge and the You tab's dot — one request, and
  // both follow what this screen writes into the cache.
  const {
    data,
    isPending,
    error,
    refetch,
  } = useQuery({ queryKey: ["notifications"], queryFn: () => api.listNotifications() })
  const items = data?.notifications ?? NO_ITEMS
  const load = useCallback(() => refetch(), [refetch])
  const pull = usePullRefresh(load)
  const hasUnread = items.some((n) => !n.readAt)

  // Opening the list clears the badge (seen); each item stays highlighted until tapped (read).
  useFocusEffect(
    useCallback(() => {
      let active = true
      void (async () => {
        try {
          await api.markNotificationsSeen()
        } catch {
          // still refresh the list
        }
        if (active) await refetch()
      })()
      return () => {
        active = false
      }
    }, [refetch])
  )

  function setReadLocally(match: (item: NotificationItem) => boolean) {
    const now = new Date().toISOString()
    queryClient.setQueryData<NotificationsData>(["notifications"], (old) =>
      old && {
        ...old,
        notifications: old.notifications.map((n) =>
          match(n) && !n.readAt ? { ...n, readAt: now, seenAt: n.seenAt ?? now } : n
        ),
      }
    )
  }

  async function onOpen(item: NotificationItem) {
    if (!item.readAt) {
      const previous = queryClient.getQueryData(["notifications"])
      setReadLocally((n) => n.id === item.id)
      try {
        await api.markNotificationRead(item.id)
      } catch {
        queryClient.setQueryData(["notifications"], previous)
      }
    }
    if (!item.href) return

    const appHref = resolveAppHref(item.href)
    if (appHref) {
      router.push(appHref)
      return
    }
    if (isExternalUrl(item.href)) {
      await Linking.openURL(item.href)
    }
  }

  async function markAllRead() {
    const previous = queryClient.getQueryData(["notifications"])
    setReadLocally(() => true)
    try {
      await api.markAllNotificationsRead()
    } catch {
      queryClient.setQueryData(["notifications"], previous)
    }
  }

  // One list per day: Today, Yesterday, then dates.
  const rows = useMemo(() => {
    const out: Row[] = []
    const today = localDayKey(new Date())
    items.forEach((item, index) => {
      const day = localDayKey(item.createdAt)
      const previous = index > 0 ? localDayKey(items[index - 1].createdAt) : null
      const next = index < items.length - 1 ? localDayKey(items[index + 1].createdAt) : null
      if (day !== previous) {
        const label = relativeDayLabel(day, today) ?? formatFullDate(item.createdAt, getViewerTimeZone())
        out.push({ kind: "day", key: `day-${day}`, label })
      }
      out.push({ kind: "item", key: item.id, item, edge: { first: day !== previous, last: day !== next } })
    })
    return out
  }, [items])

  return (
    <Screen style={{ paddingBottom: 0, paddingTop: 0 }}>
      <AnimatedFlatList
        {...collapse.scrollProps}
        data={isPending ? [] : rows}
        keyExtractor={(row: Row) => row.key}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: tabBarPad, paddingTop: collapse.paddingTop }}
        refreshControl={<RefreshControl {...pull} progressViewOffset={collapse.progressViewOffset} />}
        // Scrolls with the list, so the floating header can slide over it.
        ListHeaderComponent={
          hasUnread ? (
            <View style={styles.header}>
              <Pressable
                accessibilityRole="button"
                hitSlop={10}
                onPress={() => void markAllRead()}
                style={({ pressed }) => pressed && styles.pressed}
              >
                <Text style={[styles.markAll, { color: c.accent }]}>Mark all read</Text>
              </Pressable>
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          isPending ? (
            <PanelSkeleton rows={8} avatar={false} />
          ) : (
            <EmptyState
              title={error ? "Could not load notifications" : "You're all caught up"}
              body={error instanceof Error ? error.message : undefined}
            />
          )
        }
        renderItem={({ item: row, index }: { item: Row; index: number }) =>
          row.kind === "day" ? (
            <GroupLabel style={index === 0 ? undefined : styles.laterDay}>{row.label}</GroupLabel>
          ) : (
            <PanelRow
              edge={row.edge}
              title={row.item.title}
              titleLines={3}
              subtitle={row.item.body || undefined}
              subtitleLines={3}
              highlighted={!row.item.readAt}
              accessibilityLabel={[row.item.readAt ? null : "Unread", row.item.title, row.item.body]
                .filter(Boolean)
                .join(". ")}
              right={
                <Text style={[styles.time, { color: c.textTertiary }]}>{formatClockTime(new Date(row.item.createdAt))}</Text>
              }
              chevron={false}
              onPress={() => void onOpen(row.item)}
            />
          )
        }
      />
      <CollapsingTabHeader title="Notifications" header={collapse.header} back={{}} />
    </Screen>
  )
}

type Row =
  | { kind: "day"; key: string; label: string }
  | { kind: "item"; key: string; item: NotificationItem; edge: { first: boolean; last: boolean } }

const NO_ITEMS: NotificationItem[] = []

const styles = StyleSheet.create({
  header: {
    alignItems: "center",
    flexDirection: "row",
    gap: spacing.sm,
    justifyContent: "flex-end",
    marginBottom: spacing.xs,
  },
  markAll: { fontSize: 14, fontWeight: "600" },
  pressed: { opacity: 0.6 },
  laterDay: { marginTop: spacing.lg },
  time: { alignSelf: "flex-start", fontSize: 12, lineHeight: 20 },
})
