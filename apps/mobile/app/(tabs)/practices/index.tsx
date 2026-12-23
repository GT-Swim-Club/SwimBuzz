import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Platform, RefreshControl, StyleSheet, Text, View, type ScrollViewInstance } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useFocusEffect, useRouter } from "expo-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import type { PracticeSummary } from "@swimbuzz/shared"
import { PRIVATE_PRACTICES_ENABLED, isStaffRole } from "@swimbuzz/shared"
import { EmptyState, Screen, Skeleton, usePalette } from "@swimbuzz/ui"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { api } from "../../../src/lib/api"
import { useAuth } from "../../../src/lib/auth"
import { useTabBarScrollPadding } from "../../../src/lib/tab-bar"
import { usePracticePrefs, type DefaultPracticesView } from "../../../src/lib/view-preferences"
import { SwipeRow } from "../../../src/components/SwipeRow"
import { PracticeTagFilter, type PracticeTag } from "../../../src/components/PracticeTagFilter"
import { DeletedItemsList } from "../../../src/components/DeletedItemsList"
import {
  AnimatedScrollView,
  CollapsingTabHeader,
  useCollapsingHeader,
} from "../../../src/components/CollapsingTabHeader"
import { SearchField } from "../../../src/components/SearchField"
import { TabToolbar, ToolbarButton } from "../../../src/components/TabToolbar"
import { HeaderMenu, type MenuSection } from "../../../src/components/HeaderMenu"
import { usePracticeActions } from "../../../src/lib/item-actions"
import { PracticeSettingsMenu } from "../../../src/components/practices/PracticeSettingsMenu"
import { MonthPickerPopover } from "../../../src/components/practices/MonthPickerPopover"
import {
  PracticeRailRow,
  RailPanel,
  type RowSelection,
} from "../../../src/components/practices/PracticeRail"
import {
  RailHeader,
  SwipeArea,
  WeekRail,
  weekDays,
  weekTitle,
} from "../../../src/components/practices/WeekRail"
import {
  PracticeSelectionBar,
  SELECTION_BAR_SPACE,
} from "../../../src/components/practices/PracticeSelectionBar"
import {
  addUtcDays,
  groupPracticesByDay,
  practiceDayKey,
  practiceYardage,
  startOfUtcWeek,
  utcDayKey,
} from "../../../src/lib/practice-calendar"

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const NO_TAGS: PracticeTag[] = []
const NO_PRACTICES: PracticeSummary[] = []
/** The search + buttons row inside the floating header (40pt controls + breathing room). */

/**
 * The Practices tab, laid out like the web practices sidebar: a search + toolbar row, then a
 * week rail (or month grid, list, or Trash) as one divided list of practice rows. See PLAN.md.
 */
export default function PracticesScreen() {
  const router = useRouter()
  const { user } = useAuth()
  const isStaff = !!user && isStaffRole(user.role)
  const prefs = usePracticePrefs(isStaff)
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const tabBarPad = useTabBarScrollPadding()
  const insets = useSafeAreaInsets()
  // The week ends a little above the tab bar. On iOS the safe area inside a tab already includes the
  // tab bar, so useTabBarScrollPadding's extra height would leave a blank strip under it.
  const weekBottomPad = Platform.OS === "ios" ? insets.bottom + spacing.lg : tabBarPad
  const queryClient = useQueryClient()

  const scrollRef = useRef<ScrollViewInstance>(null)
  const scrollMetrics = useRef({ y: 0, min: 0, max: 0 })
  const collapse = useCollapsingHeader({
    onScroll: (e) => {
      const { contentOffset, contentSize, layoutMeasurement, contentInset } = e.nativeEvent
      const min = -(contentInset?.top ?? 0)
      scrollMetrics.current = {
        y: contentOffset.y,
        min,
        max: Math.max(min, contentSize.height - layoutMeasurement.height + (contentInset?.bottom ?? 0)),
      }
    },
  })
  // The week fits the screen exactly, so it doesn't scroll. Only one too full to fit (lots of
  // two-a-days, or very large text) still can, so no practice is ever out of reach.
  const weekView = prefs.view === "week"
  const [contentHeight, setContentHeight] = useState(0)
  const weekLocked = weekView && contentHeight <= collapse.fillHeight + collapse.paddingTop + 1
  const restOffset = collapse.restOffset
  useEffect(() => {
    // Coming from a scrolled list (or a fuller week): back to the top before holding still.
    if (weekLocked) scrollRef.current?.scrollTo({ y: restOffset, animated: false })
  }, [weekLocked, restOffset])
  // Without scrolling there's no pull to refresh, so returning to the tab picks up what's new.
  useFocusEffect(
    useCallback(() => {
      void queryClient.refetchQueries({ queryKey: ["practices"], stale: true })
    }, [queryClient])
  )
  /** A week/month swipe can leave the page pulled past its end (see SwipeArea): settle it. */
  const settleScroll = useCallback(() => {
    const { y, min, max } = scrollMetrics.current
    if (y < min || y > max) {
      scrollRef.current?.scrollTo({ y: Math.min(Math.max(y, min), max), animated: true })
    }
  }, [])
  const [query, setQuery] = useState("")
  const [activeTags, setActiveTags] = useState<string[]>([])
  const [weekStart, setWeekStart] = useState(() => startOfUtcWeek(new Date()))
  /** The month picker, by the month name's bottom edge on screen. */
  const [monthPickerTop, setMonthPickerTop] = useState<number | null>(null)
  const [selecting, setSelecting] = useState(false)
  const actions = usePracticeActions()
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set())

  const {
    data: practices = NO_PRACTICES,
    isPending,
    error,
    refetch: refetchPractices,
  } = useQuery({ queryKey: ["practices"], queryFn: () => api.listPractices() })

  const { data: catalog = NO_TAGS, refetch: refetchCatalog } = useQuery({
    queryKey: ["practice-tags"],
    queryFn: () => api.listPracticeTags(),
  })

  // The spinner is for a pull only, not every background refetch (e.g. returning to the tab).
  const [pulling, setPulling] = useState(false)
  const load = () => {
    setPulling(true)
    void Promise.allSettled([refetchPractices(), refetchCatalog()]).finally(() => setPulling(false))
  }

  // Drop any selected tag that no longer exists in the catalog. Keep the same array
  // when nothing is dropped, so this never re-renders on its own.
  useEffect(() => {
    setActiveTags((prev) => {
      const next = prev.filter((name) => catalog.some((tag) => tag.name === name))
      return next.length === prev.length ? prev : next
    })
  }, [catalog])

  function setCatalog(next: PracticeTag[]) {
    queryClient.setQueryData(["practice-tags"], next)
  }

  // Like web: a search shows matches as a list, and clearing it restores the view
  // that was showing before. Week and month can't show arbitrary matches.
  const preSearchViewRef = useRef<DefaultPracticesView | null>(null)
  function handleQueryChange(value: string) {
    setQuery(value)
    if (value.trim()) {
      if (preSearchViewRef.current === null) preSearchViewRef.current = prefs.view
      if (prefs.view === "week") prefs.setView("list")
    } else if (preSearchViewRef.current !== null) {
      prefs.setView(preSearchViewRef.current)
      preSearchViewRef.current = null
    }
  }

  const exitSelecting = useCallback(() => {
    setSelecting(false)
    setSelectedIds(new Set())
  }, [])

  // Trash has no select mode (same as web).
  useEffect(() => {
    if (prefs.view === "deleted") exitSelecting()
  }, [prefs.view, exitSelecting])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return practices.filter((practice) => {
      if (prefs.scope !== "all" && (prefs.scope === "mine") !== (practice.visibility === "PRIVATE")) {
        return false
      }
      if (activeTags.length && !activeTags.some((tag) => (practice.tags ?? []).includes(tag))) {
        return false
      }
      if (!q) return true
      const haystack = [practice.title, practice.location, practice.focus, ...(practice.tags ?? [])]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [practices, query, activeTags, prefs.scope])

  const byDay = useMemo(() => {
    const map = groupPracticesByDay(filtered)
    for (const list of map.values()) list.sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    return map
  }, [filtered])

  const listPractices = useMemo(() => {
    const sorted = [...filtered]
    sorted.sort((a, b) => {
      switch (prefs.sort) {
        case "date-asc":
          return a.startsAt.localeCompare(b.startsAt)
        case "yards-desc":
          return practiceYardage(b) - practiceYardage(a) || b.startsAt.localeCompare(a.startsAt)
        case "yards-asc":
          return practiceYardage(a) - practiceYardage(b) || b.startsAt.localeCompare(a.startsAt)
        default:
          return b.startsAt.localeCompare(a.startsAt)
      }
    })
    return sorted
  }, [filtered, prefs.sort])


  // "Select all" covers what the current view shows: the list, or the week's rows.
  const visibleIds = useMemo(() => {
    if (prefs.view === "list") return listPractices.map((p) => p.id)
    return weekDays(weekStart).flatMap((date) =>
      (byDay.get(utcDayKey(date)) ?? []).map((p) => p.id)
    )
  }, [prefs.view, listPractices, byDay, weekStart])

  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id))

  function toggleAllVisible() {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      for (const id of visibleIds) {
        if (allVisibleSelected) next.delete(id)
        else next.add(id)
      }
      return next
    })
  }

  // Resolved against the live list, so practices deleted elsewhere drop out on their
  // own. Oldest first, matching the exported PDF's order.
  const selectedPractices = useMemo(
    () =>
      practices
        .filter((p) => selectedIds.has(p.id))
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    [practices, selectedIds]
  )

  const selectionFor = useCallback(
    (id: string): RowSelection =>
      selecting
        ? {
            checked: selectedIds.has(id),
            onToggle: () =>
              setSelectedIds((prev) => {
                const next = new Set(prev)
                if (next.has(id)) next.delete(id)
                else next.add(id)
                return next
              }),
          }
        : null,
    [selecting, selectedIds]
  )

  function handleDeleted({ deletedIds, skipped }: { deletedIds: string[]; skipped: Array<{ id: string }> }) {
    // Practices that couldn't be moved (being edited) stay selected so they can be retried.
    if (skipped.length === 0) exitSelecting()
    else setSelectedIds(new Set(skipped.map((item) => item.id)))
    if (deletedIds.length > 0) {
      const gone = new Set(deletedIds)
      queryClient.setQueryData<PracticeSummary[]>(["practices"], (old) => old?.filter((item) => !gone.has(item.id)))
      void queryClient.invalidateQueries({ queryKey: ["practices"] })
      void queryClient.invalidateQueries({ queryKey: ["recently-deleted"] })
    }
  }

  function openPractice(id: string) {
    router.push(`/practices/${id}`)
  }

  /** Long-pressing a practice (not while selecting, when a tap ticks it). */
  function menuFor(practice: PracticeSummary): MenuSection[] {
    const isPrivate = practice.visibility === "PRIVATE"
    const canEdit = isPrivate ? !!user && practice.ownerId === user.id : isStaff
    if (selecting || !canEdit) return []
    return [
      {
        items: [
          { label: "Edit", symbol: "pencil", onPress: () => actions.edit(practice.id) },
          {
            label: "Duplicate",
            symbol: "plus.square.on.square",
            onPress: () => void actions.duplicate(practice.id),
          },
          ...(isPrivate
            ? []
            : [
                {
                  label: "Attendance",
                  symbol: "person.crop.circle.badge.checkmark",
                  onPress: () => router.push(`/practices/attendance?id=${encodeURIComponent(practice.id)}`),
                },
                {
                  label: practice.published ? "Unpublish" : "Publish",
                  symbol: practice.published ? "eye.slash" : "eye",
                  onPress: () => actions.confirmPublish(practice.id, !practice.published),
                },
              ]),
        ],
      },
      {
        items: [
          {
            label: isPrivate ? "Delete practice" : "Move to Trash",
            symbol: "trash",
            destructive: true,
            onPress: () => actions.confirmDelete(practice.id, isPrivate),
          },
        ],
      },
    ]
  }

  function goToday() {
    const now = new Date()
    setWeekStart(startOfUtcWeek(now))
  }

  const rowProps = {
    activeTags,
    cardLabel: prefs.cardLabel,
    showDraft: isStaff,
    selectionFor,
    onOpenPractice: openPractice,
    menuFor,
  }

  const canCreate = isStaff || PRIVATE_PRACTICES_ENABLED
  const tagsMenu = (
    <PracticeTagFilter
      tags={catalog}
      selected={activeTags}
      canManage={isStaff}
      onChangeTags={setCatalog}
      onChangeSelected={setActiveTags}
      renderTrigger={(openEditor) => (
        <HeaderMenu
          icon="tag"
          label={
            activeTags.length ? `Filter by tags, ${activeTags.join(", ")}` : "Filter by tags"
          }
          active={activeTags.length > 0}
          sections={[
            {
              items: [
                {
                  label: "All",
                  selected: activeTags.length === 0,
                  onPress: () => setActiveTags([]),
                },
              ],
            },
            {
              items: catalog.map((tag) => ({
                label: tag.name,
                selected: activeTags.includes(tag.name),
                onPress: () =>
                  setActiveTags((prev) =>
                    prev.includes(tag.name) ? prev.filter((name) => name !== tag.name) : [...prev, tag.name]
                  ),
              })),
            },
            // Adding and removing shared tags needs a text field, so staff get the tag sheet for that.
            { items: isStaff ? [{ label: "Edit tags…", symbol: "pencil", onPress: openEditor }] : [] },
          ]}
        />
      )}
    />
  )
  const settingsMenu = (
    <PracticeSettingsMenu prefs={prefs} isStaff={isStaff} onSelect={() => setSelecting(true)} />
  )
  const pageHeader = (
    <CollapsingTabHeader
      title="Practices"
      header={collapse.header}
      // Whoever can add a practice gets the plus on the right, and the menu on the left.
      leftAction={canCreate ? settingsMenu : undefined}
      rightAction={canCreate ? undefined : settingsMenu}
      rightPrimary={
        canCreate ? (
          <ToolbarButton
            icon="plus"
            variant="headerPrimary"
            label={isStaff ? "New practice" : "New private practice"}
            onPress={() => router.push("/practice-editor")}
          />
        ) : undefined
      }
    />
  )

  const toolbar = (
    // Trash isn't filtered by tag.
    <TabToolbar action={prefs.view === "deleted" ? undefined : tagsMenu}>
      <SearchField value={query} onChange={handleQueryChange} placeholder="Search practices" />
    </TabToolbar>
  )

  const monthPicker =
    monthPickerTop != null ? (
      <MonthPickerPopover
        top={monthPickerTop}
        onClose={() => setMonthPickerTop(null)}
        weekStart={weekStart}
        byDay={byDay}
        onPickDay={(date) => setWeekStart(startOfUtcWeek(date))}
      />
    ) : null

  if (prefs.view === "deleted") {
    return (
      <Screen style={styles.screen}>
        <DeletedItemsList
          kind="practice"
          tabBarPad={tabBarPad}
          query={query}
          sort={prefs.sort === "date-asc" ? "date-asc" : "date-desc"}
          collapse={collapse}
          header={toolbar}
        />
        {pageHeader}
      </Screen>
    )
  }

  if (isPending) {
    return (
      <Screen style={styles.screen}>
        <View style={{ paddingTop: collapse.progressViewOffset }}>
          {toolbar}
          <PracticesSkeleton styles={styles} />
        </View>
        {pageHeader}
      </Screen>
    )
  }

  const emptyListMessage = error
    ? "Could not load practices."
    : query || activeTags.length
      ? "No practices match your search."
      : prefs.scope === "mine"
        ? "No private practices yet. Create one to get started."
        : isStaff
          ? "No practices yet. Create one to get started."
          : "No practices posted yet."

  const bottomPad = (weekView ? weekBottomPad : tabBarPad) + (selecting ? SELECTION_BAR_SPACE : 0)

  let body: ReactNode
  if (prefs.view === "list") {
    body =
      listPractices.length === 0 ? (
        <View style={styles.emptyPanel}>
          <Text style={styles.emptyPanelText}>{emptyListMessage}</Text>
        </View>
      ) : (
        <RailPanel>
          {listPractices.map((practice, index) => {
            const [, month, day] = practiceDayKey(practice).split("-").map(Number)
            return (
              <SwipeRow
                key={practice.id}
                actions={
                  isStaff && !selecting
                    ? [{ label: "Duplicate", icon: "copy", onPress: () => void actions.duplicate(practice.id) }]
                    : []
                }
              >
                <PracticeRailRow
                  menu={menuFor(practice)}
                  first={index === 0}
                  practice={practice}
                  dateTop={MONTHS_SHORT[month - 1] ?? ""}
                  dateNumber={day}
                  isToday={false}
                  activeTags={activeTags}
                  cardLabel={prefs.cardLabel}
                  showDraft={isStaff}
                  selection={selectionFor(practice.id)}
                  onOpen={() => openPractice(practice.id)}
                />
              </SwipeRow>
            )
          })}
        </RailPanel>
      )
  } else {
    body = (
      <>
        <RailHeader
          title={weekTitle(weekStart)}
          onTitlePress={setMonthPickerTop}
          onPrev={() => setWeekStart(addUtcDays(weekStart, -7))}
          onNext={() => setWeekStart(addUtcDays(weekStart, 7))}
          onToday={goToday}
          isCurrent={weekStart.getTime() === startOfUtcWeek(new Date()).getTime()}
          prevLabel="Previous week"
          nextLabel="Next week"
        />
        {error ? <EmptyState title="Could not load practices" body={error.message} /> : null}
        <SwipeArea
          onPrev={() => setWeekStart((start) => addUtcDays(start, -7))}
          onNext={() => setWeekStart((start) => addUtcDays(start, 7))}
          onSwipeEnd={settleScroll}
          style={styles.weekFill}
        >
          <WeekRail weekStart={weekStart} byDay={byDay} {...rowProps} />
        </SwipeArea>
      </>
    )
  }

  return (
    <Screen style={styles.screen}>
      <AnimatedScrollView
        {...collapse.scrollProps}
        contentContainerStyle={[
          { paddingBottom: bottomPad, paddingTop: collapse.paddingTop },
          // The week rail stretches to the bottom of the screen (below the floating header)
          // instead of stopping halfway.
          weekView && { minHeight: collapse.fillHeight + collapse.paddingTop },
        ]}
        // Insets are set by hand (header band on top, bottomPad for the tab bar).
        contentInsetAdjustmentBehavior="never"
        ref={scrollRef}
        scrollEnabled={!weekLocked}
        onContentSizeChange={(_, height) => setContentHeight(height)}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={
          <RefreshControl refreshing={pulling} onRefresh={load} progressViewOffset={collapse.progressViewOffset} />
        }
      >
        {toolbar}
        {body}
      </AnimatedScrollView>
      {pageHeader}
      {selecting ? (
        <PracticeSelectionBar
          selected={selectedPractices}
          canDelete={
            isStaff ||
            (selectedPractices.length > 0 && selectedPractices.every((p) => p.visibility === "PRIVATE"))
          }
          allVisibleSelected={allVisibleSelected}
          canSelectAll={visibleIds.length > 0}
          bottomInset={insets.bottom}
          onToggleAll={toggleAllVisible}
          onCancel={exitSelecting}
          onExported={exitSelecting}
          onDeleted={handleDeleted}
        />
      ) : null}
      {monthPicker}
    </Screen>
  )
}

type PracticeStyles = ReturnType<typeof makeStyles>

/** Mirrors the loaded layout under the search row: week header, and a divided rail of seven rows. */
function PracticesSkeleton({ styles }: { styles: PracticeStyles }) {
  return (
    <View accessibilityLabel="Loading practices">
      <View style={styles.skeletonHeader}>
        <Skeleton style={{ height: 22, width: 160 }} />
        <Skeleton style={{ height: 28, width: 120, borderRadius: 14 }} />
      </View>
      <RailPanel>
        {Array.from({ length: 7 }, (_, i) => (
          <View key={i} style={[styles.skeletonRow, i > 0 && styles.skeletonDivided]}>
            <View style={styles.skeletonDate}>
              <Skeleton style={{ height: 10, width: 24 }} />
              <Skeleton style={{ height: 16, width: 18 }} />
            </View>
            <View style={{ flex: 1, gap: 6 }}>
              <Skeleton style={{ height: 14, width: i % 2 ? "55%" : "70%" }} />
              <Skeleton style={{ height: 11, width: "40%" }} />
            </View>
          </View>
        ))}
      </RailPanel>
    </View>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    // Tab home screens: no top/bottom padding — the floating header and tab bar inset the content.
    screen: { paddingBottom: 0, paddingTop: 0 },
    weekFill: { flexGrow: 1 },
    pressed: { backgroundColor: c.bgHover },
    emptyPanel: {
      alignItems: "center",
      backgroundColor: c.bgContainer,
      borderColor: c.borderSecondary,
      borderRadius: 12,
      borderWidth: 1,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xl,
    },
    emptyPanelText: { color: c.textSecondary, fontSize: 14, textAlign: "center" },
    skeletonHeader: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: spacing.sm,
    },
    skeletonRow: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.sm,
      minHeight: 62,
      paddingHorizontal: spacing.sm,
    },
    skeletonDivided: { borderTopColor: c.borderSecondary, borderTopWidth: StyleSheet.hairlineWidth },
    skeletonDate: { alignItems: "center", gap: 4, width: 50 },
  })
}
