import { useCallback, useMemo, useState } from "react"
import { RefreshControl, StyleSheet, View } from "react-native"
import { useLocalSearchParams, useRouter } from "expo-router"
import { useQuery } from "@tanstack/react-query"
import {
  athleteDisplayName,
  defaultSeason,
  formatSeasonLabel,
  isStaffRole,
  missingClearance,
  type ClearanceListAthlete,
} from "@swimbuzz/shared"
import { EmptyState, ErrorBlock, Muted, Screen } from "@swimbuzz/ui"
import { spacing } from "@swimbuzz/tokens"
import { api } from "../../../src/lib/api"
import { useAuth } from "../../../src/lib/auth"
import { AnimatedFlatList, CollapsingTabHeader, useCollapsingHeader } from "../../../src/components/CollapsingTabHeader"
import { useTabBarScrollPadding } from "../../../src/lib/tab-bar"
import { usePullRefresh } from "../../../src/lib/use-pull-refresh"
import { PanelSkeleton } from "../../../src/components/ListSkeletons"
import { PanelRow } from "../../../src/components/Panel"
import { SearchField } from "../../../src/components/SearchField"
import { FilterPill } from "../../../src/components/SheetOptions"
import { TextToggle } from "../../../src/components/TextToggle"
import { ClearanceBadge } from "../../../src/components/ClearanceBadge"

type Show = "uncleared" | "all"


/**
 * Staff: physical & concussion clearance (one-and-done) for a season's roster — defaults to the
 * athletes still missing one. Corrections happen on the athlete's screen; the
 * sheet import is on the web roster (Clearance → Import).
 */
export default function ClearanceScreen() {
  const router = useRouter()
  const { user } = useAuth()
  const isStaff = !!user && isStaffRole(user.role)
  const tabBarPad = useTabBarScrollPadding()
  const collapse = useCollapsingHeader()
  const pageHeader = <CollapsingTabHeader title="Clearance" header={collapse.header} back={{ fallbackHref: "/roster" }} />
  const params = useLocalSearchParams<{ season?: string }>()
  const [seasonState, setSeasonState] = useState<string | null>(params.season ?? null)
  const [show, setShow] = useState<Show>("uncleared")
  const [query, setQuery] = useState("")

  const { data: seasons = [] } = useQuery({ queryKey: ["seasons"], queryFn: () => api.listSeasons() })
  const season = seasonState ?? defaultSeason(seasons) ?? null

  const { data, isPending, error, refetch } = useQuery({
    queryKey: ["clearance", season],
    queryFn: () => api.listClearance(season as string),
    enabled: isStaff && !!season,
  })

  const load = useCallback(() => refetch(), [refetch])
  const pull = usePullRefresh(load)

  const athletes = useMemo(() => data?.athletes ?? [], [data])
  const uncleared = useMemo(
    () => athletes.filter((a) => missingClearance(a).length > 0),
    [athletes]
  )
  const rows = useMemo(() => {
    const pool = show === "all" ? athletes : uncleared
    const q = query.trim().toLowerCase()
    return q ? pool.filter((a) => athleteDisplayName(a).toLowerCase().includes(q)) : pool
  }, [athletes, uncleared, show, query])

  if (!isStaff) {
    return (
      <Screen style={{ paddingTop: spacing.md + collapse.progressViewOffset }}>
        <ErrorBlock message="Only coaches and execs can see clearance." />
        {pageHeader}
      </Screen>
    )
  }

  const pending = isPending && !!season
  // Scrolls with the list, so the floating header can slide over it.
  const topBlock = (
    <View style={styles.top}>
      <Muted style={styles.summary}>
        {athletes.length === 0
          ? "Physical and concussion baseline test, each completed once."
          : uncleared.length === 0
            ? `All ${athletes.length} athletes are cleared.`
            : `${uncleared.length} of ${athletes.length} not cleared. Import the clearance sheet from the web roster.`}
      </Muted>
      <View style={styles.filters}>
        <SearchField value={query} onChange={setQuery} placeholder="Search by name" />
        {season && seasons.length > 1 ? (
          <FilterPill
            label={formatSeasonLabel(season)}
            accessibilityLabel={`Season: ${formatSeasonLabel(season)}`}
            options={seasons.map((s) => ({ value: s, label: formatSeasonLabel(s) }))}
            value={season}
            onPick={setSeasonState}
          />
        ) : null}
      </View>
      <TextToggle
        value={show}
        onChange={setShow}
        options={[
          { value: "uncleared", label: `Not cleared (${uncleared.length})` },
          { value: "all", label: `Everyone (${athletes.length})` },
        ]}
      />
    </View>
  )

  return (
    <Screen style={{ paddingBottom: 0, paddingTop: 0 }}>
      <AnimatedFlatList
        {...collapse.scrollProps}
        data={pending ? [] : rows}
        keyExtractor={(item: ClearanceListAthlete) => item.athleteId}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: tabBarPad, paddingTop: collapse.paddingTop }}
        refreshControl={<RefreshControl {...pull} progressViewOffset={collapse.progressViewOffset} />}
        ListHeaderComponent={topBlock}
        ListEmptyComponent={
          pending ? (
            <PanelSkeleton rows={8} avatar={false} trailing />
          ) : (
            <EmptyState
              title={
                error
                  ? "Could not load clearance"
                  : query
                    ? "No matching athletes"
                    : show === "uncleared" && athletes.length > 0
                      ? "Everyone is cleared"
                      : "No athletes this season"
              }
              body={error instanceof Error ? error.message : undefined}
            />
          )
        }
        renderItem={({ item, index }: { item: ClearanceListAthlete; index: number }) => (
          <PanelRow
            edge={{ first: index === 0, last: index === rows.length - 1 }}
            title={athleteDisplayName(item)}
            right={missingClearance(item).length > 0 ? <ClearanceBadge missing={missingClearance(item)} /> : undefined}
            chevron
            onPress={() => router.push(`/roster/${item.athleteId}`)}
          />
        )}
      />
      {pageHeader}
    </Screen>
  )
}

const styles = StyleSheet.create({
  top: { marginBottom: spacing.md },
  summary: { marginBottom: spacing.sm, marginTop: spacing.xxs },
  filters: { alignItems: "center", flexDirection: "row", gap: spacing.xs, marginBottom: spacing.sm },
})
