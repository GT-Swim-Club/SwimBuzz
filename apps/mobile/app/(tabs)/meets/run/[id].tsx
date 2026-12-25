import { useCallback, useEffect, useState, useSyncExternalStore } from "react"
import { Alert } from "react-native"
import { useLocalSearchParams } from "expo-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import type { IntrasquadState } from "@swimbuzz/shared"
import { nextStep, RUN_TABS, type RunTab } from "@swimbuzz/shared/intrasquad"
import { spacing } from "@swimbuzz/tokens"
import { ErrorBlock, Screen } from "@swimbuzz/ui"
import { AnimatedScrollView, CollapsingTabHeader, useCollapsingHeader } from "../../../../src/components/CollapsingTabHeader"
import { FilePreviewModal } from "../../../../src/components/FilePreviewModal"
import { EntriesTab } from "../../../../src/components/intrasquad/EntriesTab"
import { EventsTab } from "../../../../src/components/intrasquad/EventsTab"
import { HeatsTab } from "../../../../src/components/intrasquad/HeatsTab"
import { RelaysTab } from "../../../../src/components/intrasquad/RelaysTab"
import { confirmLeave, ResultsTab } from "../../../../src/components/intrasquad/ResultsTab"
import { TeamsTab } from "../../../../src/components/intrasquad/TeamsTab"
import { PageSkeleton } from "../../../../src/components/ListSkeletons"
import { PageTitle } from "../../../../src/components/PageHeader"
import { TextToggle } from "../../../../src/components/TextToggle"
import { api } from "../../../../src/lib/api"
import { openRunSession } from "../../../../src/lib/intrasquad-run"
import { useIntrasquadSheet } from "../../../../src/lib/use-intrasquad-sheet"
import { useTabBarScrollPadding } from "../../../../src/lib/tab-bar"
import { usePoll } from "../../../../src/lib/use-poll"

/** Staff: everything to run an intrasquad, from its events to its results. */
export default function RunMeetScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const collapse = useCollapsingHeader({ largeTitle: true })
  const tabBarPad = useTabBarScrollPadding()
  const { data, isPending, error } = useQuery({
    queryKey: ["intrasquad", id] as const,
    queryFn: () => api.getIntrasquad(id as string),
    enabled: Boolean(id),
    // Only to open with: from there the session keeps itself up to date.
    staleTime: Infinity,
    gcTime: 0,
    meta: { persist: false },
  })
  const header = <CollapsingTabHeader title="Run Meet" header={collapse.header} back={{ fallbackHref: "/meets" }} />

  if (isPending) {
    return (
      <Screen style={{ paddingTop: spacing.md + collapse.progressViewOffset }}>
        <PageSkeleton toggle label="Loading meet" />
        {header}
      </Screen>
    )
  }
  return (
    <Screen style={{ paddingTop: 0 }}>
      <AnimatedScrollView
        {...collapse.scrollProps}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ gap: spacing.md, paddingBottom: tabBarPad, paddingTop: collapse.paddingTop }}
      >
        <PageTitle>Run Meet</PageTitle>
        {error ? <ErrorBlock message={error.message} /> : null}
        {data ? <RunMeet initial={data} /> : null}
      </AnimatedScrollView>
      {header}
    </Screen>
  )
}

function RunMeet({ initial }: { initial: IntrasquadState }) {
  const queryClient = useQueryClient()
  const { meetId } = initial
  const [session] = useState(() => openRunSession(initial))
  const { state, pending, saving, error, buildingRelays } = useSyncExternalStore(session.subscribe, session.getSnapshot)
  const [tab, setTab] = useState<RunTab>(() => nextStep(initial))
  /** Times typed on the Results tab and not saved. */
  const [dirty, setDirty] = useState(false)
  const sheet = useIntrasquadSheet(meetId)

  // Times come in from timers during the meet; before it, sign-ups.
  usePoll(
    useCallback(() => void session.poll(), [session]),
    state.heatSheetFinal && state.settings.phoneTiming ? 4000 : 15_000
  )
  useEffect(() => {
    if (!error) return
    Alert.alert("Could not save", error)
    session.setError(null)
  }, [error, session])
  // The meet's page shows what changed here.
  useEffect(() => () => void queryClient.invalidateQueries({ queryKey: ["meet", meetId] }), [queryClient, meetId])

  function choose(next: RunTab) {
    if (next === tab) return
    confirmLeave(dirty, () => {
      setDirty(false)
      setTab(next)
    })
  }

  const props = { state, run: session.run, pending, saving, goTo: choose, buildRelays: session.buildRelays, buildingRelays }
  return (
    <>
      <TextToggle options={RUN_TABS} value={tab} onChange={choose} />
      {tab === "events" ? <EventsTab {...props} /> : null}
      {tab === "entries" ? <EntriesTab {...props} /> : null}
      {tab === "teams" ? <TeamsTab {...props} /> : null}
      {tab === "relays" ? <RelaysTab {...props} /> : null}
      {tab === "heats" ? <HeatsTab {...props} openSheet={sheet.open} openingSheet={sheet.opening} /> : null}
      {tab === "results" ? <ResultsTab {...props} dirty={dirty} setDirty={setDirty} /> : null}
      <FilePreviewModal {...sheet.preview} />
    </>
  )
}
