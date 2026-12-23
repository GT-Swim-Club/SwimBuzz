import { useCallback, useMemo, useState } from "react"
import { RefreshControl, StyleSheet, Text, View } from "react-native"
import { useLocalSearchParams, useRouter } from "expo-router"
import { useQuery } from "@tanstack/react-query"
import { athletePreferredName, formatMonthYear, formatTime, markUnofficial } from "@swimbuzz/shared"
import { EmptyState, ErrorBlock, Screen, usePalette } from "@swimbuzz/ui"
import { spacing } from "@swimbuzz/tokens"
import { api } from "../../../src/lib/api"
import { useTabBarScrollPadding } from "../../../src/lib/tab-bar"
import { usePullRefresh } from "../../../src/lib/use-pull-refresh"
import type { SwimRow } from "../../../src/components/athlete-swims"
import { AnimatedScrollView, CollapsingTabHeader, useCollapsingHeader } from "../../../src/components/CollapsingTabHeader"
import { PageSkeleton } from "../../../src/components/ListSkeletons"
import { PageTitle } from "../../../src/components/PageHeader"
import { GroupLabel, Panel, PanelRow } from "../../../src/components/Panel"
import { ProgressionChart } from "../../../src/components/ProgressionSection"

/** One event's progression for an athlete, opened from a row in their PB table. */
export default function ProgressionScreen() {
  const { id, event = "", course = "SCY" } = useLocalSearchParams<{ id: string; event: string; course: string }>()
  const router = useRouter()
  const c = usePalette()
  const tabBarPad = useTabBarScrollPadding()
  const collapse = useCollapsingHeader({ largeTitle: true })
  const [dragging, setDragging] = useState(false)
  const pageHeader = (
    <CollapsingTabHeader title={event} header={collapse.header} back={{ fallbackHref: id ? `/roster/${id}` : "/roster" }} />
  )

  // Same query as the profile, so opening an event from there is instant.
  const { data: athlete, isPending, error, refetch } = useQuery({
    queryKey: ["athlete", id],
    queryFn: () => api.getAthlete(id as string),
    enabled: Boolean(id),
  })
  const load = useCallback(() => refetch(), [refetch])
  const pull = usePullRefresh(load)

  // Newest first; on the same day, the faster swim first.
  const swims = useMemo(
    () =>
      (Array.isArray(athlete?.swims) ? (athlete.swims as SwimRow[]) : [])
        .filter((swim) => swim.event === event && swim.course === course && typeof swim.timeMs === "number")
        .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || (a.timeMs ?? 0) - (b.timeMs ?? 0)),
    [athlete, event, course]
  )
  const pbMs = Math.min(...swims.map((swim) => swim.timeMs as number))

  if (!id || !athlete) {
    return (
      <Screen style={{ paddingTop: spacing.xs + collapse.progressViewOffset }}>
        {id && isPending ? (
          <PageSkeleton label="Loading progression" />
        ) : (
          <ErrorBlock message={!id ? "Not found" : error instanceof Error ? error.message : "Failed to load athlete"} />
        )}
        {pageHeader}
      </Screen>
    )
  }

  return (
    <Screen style={{ paddingBottom: 0, paddingTop: 0 }}>
      <AnimatedScrollView
        {...collapse.scrollProps}
        scrollEnabled={!dragging}
        contentContainerStyle={{ paddingBottom: tabBarPad, paddingTop: collapse.paddingTop }}
        refreshControl={<RefreshControl {...pull} progressViewOffset={collapse.progressViewOffset} />}
      >
        <View style={styles.title}>
          <PageTitle>{event}</PageTitle>
          <Text style={[styles.athlete, { color: c.textSecondary }]}>{athletePreferredName(athlete)}</Text>
        </View>
        {swims.length === 0 ? (
          <EmptyState title={`No ${event} swims in ${course}`} />
        ) : (
          <>
            <ProgressionChart swims={swims} event={event} course={course} onDragChange={setDragging} />
            <GroupLabel style={styles.label}>{`${swims.length} ${swims.length === 1 ? "swim" : "swims"}`}</GroupLabel>
            <Panel>
              {swims.map((swim, index) => {
                const isPb = swim.timeMs === pbMs
                const meetId = swim.meetRef?.id
                return (
                  <PanelRow
                    key={swim.id ?? `${swim.date}-${swim.timeMs}-${index}`}
                    first={index === 0}
                    title={swim.meetRef?.name || swim.meet || "Meet"}
                    subtitle={[swim.date ? formatMonthYear(swim.date) : null, isPb ? "PB" : null]
                      .filter(Boolean)
                      .join(" · ")}
                    right={
                      <Text style={[styles.time, { color: isPb ? c.accent : c.text }]}>
                        {markUnofficial(formatTime(swim.timeMs as number), swim.meetRef?.unofficial)}
                      </Text>
                    }
                    chevron={Boolean(meetId)}
                    onPress={meetId ? () => router.push(`/meets/${meetId}`) : undefined}
                  />
                )
              })}
            </Panel>
          </>
        )}
      </AnimatedScrollView>
      {pageHeader}
    </Screen>
  )
}

const styles = StyleSheet.create({
  title: { marginBottom: spacing.md, marginTop: spacing.xs },
  athlete: { fontSize: 14, marginTop: 2 },
  label: { marginTop: spacing.lg },
  time: { fontSize: 16, fontVariant: ["tabular-nums"], fontWeight: "700" },
})
