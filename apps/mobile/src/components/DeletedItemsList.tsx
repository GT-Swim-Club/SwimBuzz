import { useCallback, type ReactNode } from "react"
import { Alert, RefreshControl, Text, View } from "react-native"
import { formatFullDate, recoveryCountdown } from "@swimbuzz/shared"
import type { DeletedItem } from "@swimbuzz/api"
import {
  EmptyState,
  usePalette,
  useToast,
} from "@swimbuzz/ui"
import { HeaderMenu } from "./HeaderMenu"
import { Icon } from "./Icon"
import { PanelSkeleton } from "./ListSkeletons"
import { PanelRow } from "./Panel"
import { RelativeDateText } from "./RelativeDateText"
import { SwipeRow } from "./SwipeRow"
import { usePullRefresh } from "../lib/use-pull-refresh"
import { useDeletedItems } from "../lib/use-deleted-items"
import { AnimatedFlatList, type CollapsingHeader } from "./CollapsingTabHeader"

export function DeletedItemsList({
  kind,
  tabBarPad,
  query = "",
  sort,
  collapse,
  header,
}: {
  kind: "practice" | "meet"
  tabBarPad: number
  /** Filters by name — the Practices toolbar's search. */
  query?: string
  /** By the item's date; omitted keeps the server's order (most recently deleted first). */
  sort?: "date-desc" | "date-asc"
  /** On a tab home screen: scroll under (and hide/show) its floating header. */
  collapse?: CollapsingHeader
  /** Rows above the list that scroll with it (e.g. the meets Trash's back row). */
  header?: ReactNode
}) {
  const c = usePalette()
  const { showToast } = useToast()
  const { items: allItems, error, isPending, busyId, restore, purge, refetch } =
    useDeletedItems(kind, true)
  const load = useCallback(async () => refetch(), [refetch])
  const pull = usePullRefresh(load)
  const qLower = query.trim().toLowerCase()
  const filtered = qLower ? allItems.filter((item) => item.name.toLowerCase().includes(qLower)) : allItems
  const items = sort
    ? [...filtered].sort((a, b) =>
        sort === "date-asc" ? a.startsAt.localeCompare(b.startsAt) : b.startsAt.localeCompare(a.startsAt)
      )
    : filtered

  async function handleRestore(item: DeletedItem) {
    try {
      await restore(item)
      showToast(`${item.name} restored.`)
    } catch (err) {
      Alert.alert("Could not restore", err instanceof Error ? err.message : "Something went wrong")
    }
  }

  async function handlePermanentDelete(item: DeletedItem) {
    try {
      await purge(item)
      showToast(`${item.name} permanently deleted.`)
    } catch (err) {
      Alert.alert("Could not delete", err instanceof Error ? err.message : "Something went wrong")
    }
  }

  function confirmPermanentDelete(item: DeletedItem) {
    Alert.alert(
      `Delete ${item.name} permanently?`,
      item.kind === "meet" && item.deleteSwimsOnPurge
        ? "This can't be undone. Its swims will be permanently deleted too."
        : "This can't be undone.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: () => void handlePermanentDelete(item) },
      ]
    )
  }

  if (isPending) {
    return (
      <View style={{ paddingTop: collapse?.progressViewOffset ?? 0 }}>
        {header}
        <PanelSkeleton rows={5} trailing />
      </View>
    )
  }

  return (
    <>
      <AnimatedFlatList
        {...collapse?.scrollProps}
        data={items}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        ListHeaderComponent={header ? <>{header}</> : undefined}
        contentContainerStyle={{ paddingBottom: tabBarPad, paddingTop: collapse?.paddingTop ?? 0 }}
        refreshControl={
          <RefreshControl
            {...pull}
            progressViewOffset={collapse?.progressViewOffset}
          />
        }
        ListEmptyComponent={
          <EmptyState
            title={
              error
                ? "Could not load Trash"
                : qLower && allItems.length > 0
                  ? `No deleted ${kind}s match your search`
                  : "Trash is empty"
            }
            body={error instanceof Error ? error.message : undefined}
          />
        }
        renderItem={({ item, index }) => {
          const countdown = recoveryCountdown(item.purgeAfter)
          const toneColor =
            countdown.tone === "expired" ? c.error : countdown.tone === "warning" ? c.warningText : c.textSecondary
          return (
            <SwipeRow
              actions={
                busyId === item.id
                  ? []
                  : [
                      ...(item.canRestore
                        ? [{ label: "Restore", icon: "rotateCcw" as const, onPress: () => void handleRestore(item) }]
                        : []),
                      {
                        label: "Delete",
                        icon: "trash" as const,
                        destructive: true,
                        onPress: () => confirmPermanentDelete(item),
                      },
                    ]
              }
            >
              <PanelRow
                edge={{ first: index === 0, last: index === items.length - 1 }}
                title={item.name}
                titleLines={2}
                left={
                  <Icon
                    color={c.textTertiary}
                    name={item.kind === "practice" ? "fileText" : "trophy"}
                    size={20}
                  />
                }
                subtitleSegments={[
                  <RelativeDateText
                    value={item.startsAt}
                    kind="event"
                    timeZone={item.timeZone}
                    absolute={formatFullDate(item.startsAt, item.timeZone)}
                    style={{ fontSize: 13, color: c.textSecondary }}
                  />,
                  <Text style={{ fontSize: 13, fontWeight: "600", color: toneColor }}>{countdown.label}</Text>,
                ]}
                right={
                  <HeaderMenu
                    variant="default"
                    label={`${item.name} options`}
                    busy={busyId === item.id}
                    sections={[
                      {
                        items: [
                          {
                            label: item.canRestore ? "Restore" : "Expired",
                            symbol: "arrow.uturn.backward",
                            disabled: busyId === item.id || !item.canRestore,
                            onPress: () => void handleRestore(item),
                          },
                        ],
                      },
                      {
                        items: [
                          {
                            label: "Delete permanently",
                            symbol: "trash",
                            destructive: true,
                            disabled: busyId === item.id,
                            onPress: () => confirmPermanentDelete(item),
                          },
                        ],
                      },
                    ]}
                  />
                }
              />
            </SwipeRow>
          )
        }}
      />
    </>
  )
}
