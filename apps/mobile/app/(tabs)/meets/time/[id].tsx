import type { TextInputInstance } from "react-native"
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native"
import { useLocalSearchParams } from "expo-router"
import AsyncStorage from "@react-native-async-storage/async-storage"
import { useQuery } from "@tanstack/react-query"
import { ApiError } from "@swimbuzz/api"
import { formatTime, intrasquadEventName, parseTypedTime, punctuateTypedTime, typeTimeKey } from "@swimbuzz/shared"
import {
  canTime,
  laneSwims,
  splitIntervals,
  swimKey,
  TimerRejected,
  TimingSession,
  watchLabel,
  type IntrasquadTiming,
  type TimerEvent,
  type TimerSave,
  type TimerSwim,
  type WatchEntry,
} from "@swimbuzz/shared/intrasquad"
import { radii, spacing, type ColorPalette } from "@swimbuzz/tokens"
import { Button, ErrorBlock, Screen, usePalette } from "@swimbuzz/ui"
import { AnimatedScrollView, CollapsingTabHeader, useCollapsingHeader } from "../../../../src/components/CollapsingTabHeader"
import { Icon } from "../../../../src/components/Icon"
import { ButtonRow, EventBadge, Score, TeamPillFor } from "../../../../src/components/intrasquad/ui"
import { TIME_PAD_HEIGHT, TimePad } from "../../../../src/components/intrasquad/TimePad"
import { PageSkeleton } from "../../../../src/components/ListSkeletons"
import { PageTitle } from "../../../../src/components/PageHeader"
import { EmptyPanel, Panel, PanelRow } from "../../../../src/components/Panel"
import { api } from "../../../../src/lib/api"
import { useAuth } from "../../../../src/lib/auth"
import { useTabBarScrollPadding } from "../../../../src/lib/tab-bar"
import { useThemePreference } from "../../../../src/lib/theme"
import { usePoll } from "../../../../src/lib/use-poll"

const POLL_MS = 6000

/** For a timer: pick a lane, then type each heat's time as it finishes. */
export default function TimeLaneScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { user } = useAuth()
  const collapse = useCollapsingHeader({ largeTitle: true })
  const tabBarPad = useTabBarScrollPadding()
  /** Types in the focused time box; null when none is. */
  const [typeKey, setTypeKey] = useState<TypeKey | null>(null)
  const { data, isPending, error } = useQuery({
    queryKey: ["meet-timing", id] as const,
    queryFn: () => api.getIntrasquadTiming(id as string),
    enabled: Boolean(id && user),
    // Only to open with: from there the session keeps itself up to date.
    staleTime: Infinity,
    gcTime: 0,
    meta: { persist: false },
  })
  const header = <CollapsingTabHeader title="Time a Lane" header={collapse.header} back={{ fallbackHref: "/meets" }} />

  if (isPending) {
    return (
      <Screen style={{ paddingTop: spacing.md + collapse.progressViewOffset }}>
        <PageSkeleton label="Loading lanes" />
        {header}
      </Screen>
    )
  }
  return (
    <Screen style={{ paddingTop: 0 }}>
      <AnimatedScrollView
        {...collapse.scrollProps}
        keyboardShouldPersistTaps="handled"
        // Scrolling away puts the pad down, as it would a keyboard.
        onScrollBeginDrag={closePad}
        contentContainerStyle={{ gap: spacing.md, paddingBottom: tabBarPad + (typeKey ? TIME_PAD_HEIGHT : 0), paddingTop: collapse.paddingTop }}
      >
        <PageTitle>Time a Lane</PageTitle>
        {error ? <ErrorBlock message={error.message} /> : null}
        {data && user ? <LaneTimer meetId={id as string} userId={user.id} initial={data} onType={setTypeKey} /> : null}
      </AnimatedScrollView>
      {typeKey ? <TimePad onKey={typeKey.press} onDone={closePad} /> : null}
      {header}
    </Screen>
  )
}

/** The pad shows while a time box is focused. */
const closePad = () => TextInput.State.currentlyFocusedInput()?.blur()

/** Sends the pad's keys to a time box. */
type TypeKey = { press: (key: string) => void }

function openSession(meetId: string, userId: string, initial: IntrasquadTiming) {
  const key = `swimbuzz.timerSaves:${meetId}:${userId}`
  return new TimingSession(initial, {
    save: async (save) => {
      try {
        return await api.saveIntrasquadTime(meetId, save)
      } catch (err) {
        // Signed out, offline or a server hiccup: keep the time and try again.
        if (err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 401) throw new TimerRejected(err.message)
        throw err
      }
    },
    poll: (version) => api.pollIntrasquadTiming(meetId, version),
    store: {
      read: async () => JSON.parse((await AsyncStorage.getItem(key)) ?? "[]") as TimerSave[],
      write: (saves) => AsyncStorage.setItem(key, JSON.stringify(saves)),
    },
  })
}

function LaneTimer({
  meetId,
  userId,
  initial,
  onType,
}: {
  meetId: string
  userId: string
  initial: IntrasquadTiming
  onType: (typeKey: TypeKey | null) => void
}) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const [session] = useState(() => openSession(meetId, userId, initial))
  const { timing, unsaved, offline, error } = useSyncExternalStore(session.subscribe, session.getSnapshot)
  const laneKey = `swimbuzz.timerLane:${meetId}`
  const [lane, setLane] = useState<number | null>(null)
  /** An earlier (or later) swim opened from the list; otherwise the next one to time. */
  const [picked, setPicked] = useState<string | null>(null)

  useEffect(() => {
    void AsyncStorage.getItem(laneKey).then((saved) => {
      if (saved != null && initial.lanes.includes(Number(saved))) setLane((current) => current ?? Number(saved))
    })
  }, [laneKey, initial.lanes])
  useEffect(() => session.dispose, [session])
  usePoll(useCallback(() => void session.poll(), [session]), POLL_MS)

  function chooseLane(next: number) {
    setLane(next)
    setPicked(null)
    void AsyncStorage.setItem(laneKey, String(next)).catch(() => {})
  }

  const settings = { teamOne: timing.teams[0], teamTwo: timing.teams[1] }
  const events = new Map(timing.events.map((e) => [e.id, e]))
  const { swims, next, posted } = lane == null ? { swims: [], next: null, posted: new Set<string>() } : laneSwims(timing, lane)
  const current = swims.find((s) => swimKey(s) === picked) ?? next

  return (
    <>
      <Score settings={settings} score={timing.score} />
      <View style={styles.lanes}>
        <Text style={styles.lanesLabel}>Lane</Text>
        {timing.lanes.map((n) => (
          <Pressable
            key={n}
            accessibilityRole="button"
            accessibilityLabel={`Lane ${n}`}
            accessibilityState={{ selected: n === lane }}
            onPress={() => chooseLane(n)}
            style={({ pressed }) => [styles.lane, n === lane && styles.laneOn, pressed && n !== lane && styles.pressed]}
          >
            <Text style={[styles.laneText, n === lane && styles.laneTextOn]}>{n}</Text>
          </Pressable>
        ))}
      </View>

      {offline ? (
        <Text style={styles.offline}>{"No connection. Your times are kept and will save when it's back."}</Text>
      ) : null}
      {error ? <ErrorBlock message={error} /> : null}

      {lane == null ? (
        <EmptyPanel>Choose your lane.</EmptyPanel>
      ) : (
        <>
          {current ? (
            <SwimForm
              swim={current}
              event={events.get(current.eventId)!}
              settings={settings}
              onType={onType}
              onSave={(entry) => {
                session.save({ eventId: current.eventId, heat: current.heat, lane: current.lane, entry })
                setPicked(null)
              }}
              onCancel={picked && next && swimKey(next) !== picked ? () => setPicked(null) : null}
            />
          ) : (
            <EmptyPanel>{swims.length > 0 ? `Lane ${lane} is done.` : `Nobody's in lane ${lane}.`}</EmptyPanel>
          )}
          {swims.length > 0 ? (
            <Panel>
              {swims.map((swim, index) => {
                const event = events.get(swim.eventId)!
                const key = swimKey(swim)
                return (
                  <PanelRow
                    key={key}
                    first={index === 0}
                    highlighted={current != null && key === swimKey(current)}
                    title={swim.name}
                    subtitle={`${intrasquadEventName(event)} · Heat ${swim.heat}`}
                    subtitleLines={1}
                    chevron={false}
                    onPress={canTime(swim, posted.has(swim.eventId)) ? () => setPicked(key) : undefined}
                    left={<EventBadge number={event.number} />}
                    right={
                      <View style={styles.rowEnd}>
                        {unsaved.has(key) ? <Text style={styles.saving}>Saving…</Text> : null}
                        {swim.mine ? <Text style={styles.mine}>{watchLabel(swim.mine)}</Text> : null}
                        {posted.has(swim.eventId) ? <Icon name="check" size={16} color={c.successText} accessibilityLabel="Posted" /> : null}
                      </View>
                    }
                  />
                )
              })}
            </Panel>
          ) : null}
        </>
      )}
    </>
  )
}

/** Typed times for one swim. */
const draftOf = (swim: TimerSwim, event: TimerEvent) => ({
  key: swimKey(swim),
  time: swim.mine?.ms != null ? formatTime(swim.mine.ms) : "",
  splits: event.splits.map((_, i) => (swim.mine?.splitMs[i] != null ? formatTime(swim.mine.splitMs[i]) : "")),
  error: null as string | null,
})

function SwimForm({
  swim,
  event,
  settings,
  onType,
  onSave,
  onCancel,
}: {
  swim: TimerSwim
  event: TimerEvent
  settings: { teamOne: string; teamTwo: string }
  onType: (typeKey: TypeKey | null) => void
  onSave: (entry: WatchEntry | null) => void
  onCancel: (() => void) | null
}) {
  const c = usePalette()
  const { colorScheme } = useThemePreference()
  const styles = useMemo(() => makeStyles(c), [c])
  const [draft, setDraft] = useState(() => draftOf(swim, event))
  // On to the next swimmer in the same boxes, so the keyboard stays up between heats.
  if (draft.key !== swimKey(swim)) setDraft(draftOf(swim, event))
  const { time, splits, error } = draft
  const input = useRef<TextInputInstance>(null)
  const ms = parseTypedTime(time)
  const { key: shownKey } = draft
  // Each swim starts at its time, even straight after typing a split.
  useEffect(() => input.current?.focus(), [shownKey])
  useEffect(() => () => onType(null), [onType])

  /** A box the pad types in, with no keyboard: a split by its place, or null for the time. */
  const padInput = (place: number | null) => ({
    showSoftInputOnFocus: false,
    onBlur: () => onType(null),
    onFocus: () =>
      onType({
        press: (key) =>
          setDraft((d) =>
            place == null
              ? { ...d, time: typeTimeKey(d.time, key), error: null }
              : { ...d, splits: d.splits.map((s, x) => (x === place ? typeTimeKey(s, key) : s)), error: null }
          ),
      }),
  })
  const fail = (message: string) => setDraft((d) => ({ ...d, error: message }))

  function save() {
    if (ms == null) {
      input.current?.focus()
      return fail("Enter the time")
    }
    const splitMs = splits.filter((s) => s.trim()).map(parseTypedTime)
    if (splitMs.length > 0 && (splitMs.includes(null) || !splitIntervals(splitMs as number[], ms, event.splits.length))) {
      return fail("Check the splits, or leave them all empty")
    }
    onSave({ ms, splitMs: splitMs as number[] })
  }

  function clear() {
    onSave(null)
    // The same swim can still be the one to time, so the boxes empty with it.
    setDraft((d) => ({ ...d, time: "", splits: d.splits.map(() => ""), error: null }))
    input.current?.focus()
  }

  function noShow() {
    Alert.alert(`${swim.name} didn't swim?`, undefined, [
      { text: "Cancel", style: "cancel" },
      { text: "No Show", onPress: () => onSave({ ms: null, splitMs: [] }) },
    ])
  }

  function disqualify() {
    Alert.alert(`Disqualify ${swim.name}?`, undefined, [
      { text: "Cancel", style: "cancel" },
      // A time already typed is kept with it.
      { text: "Disqualify", style: "destructive", onPress: () => onSave({ ms, splitMs: [], dq: true }) },
    ])
  }

  return (
    <Panel style={styles.form}>
      <View style={styles.formHead}>
        <EventBadge number={event.number} />
        <Text numberOfLines={1} style={styles.formEvent}>
          {intrasquadEventName(event)}
        </Text>
        <Text style={styles.formHeat}>
          Heat {swim.heat} of {swim.heats}
        </Text>
      </View>
      <View style={styles.formBody}>
        <View>
          <View style={styles.nameRow}>
            <Text numberOfLines={1} style={styles.name}>
              {swim.name}
            </Text>
            {event.isRelay ? null : <TeamPillFor settings={settings} team={swim.team} />}
          </View>
          {swim.legs.length > 0 ? <Text style={styles.legs}>{swim.legs.join(", ")}</Text> : null}
        </View>
        {event.splits.length > 0 ? (
          <View style={styles.splits}>
            {event.splits.map((mark, i) => (
              <TextInput
                key={mark}
                {...padInput(i)}
                accessibilityLabel={`Split at ${mark}`}
                placeholder={String(mark)}
                placeholderTextColor={c.textQuaternary}
                keyboardAppearance={colorScheme}
                keyboardType="decimal-pad"
                value={splits[i]}
                onChangeText={(value) => setDraft((d) => ({ ...d, splits: d.splits.map((s, x) => (x === i ? punctuateTypedTime(value, s) : s)) }))}
                style={styles.split}
              />
            ))}
          </View>
        ) : null}
        <View>
          {/* Side by side, so the keyboard never covers Save. */}
          <View style={styles.timeRow}>
            <TextInput
              ref={input}
              {...padInput(null)}
              autoFocus
              accessibilityLabel="Time"
              placeholder="Time"
              placeholderTextColor={c.textQuaternary}
              keyboardAppearance={colorScheme}
              keyboardType="decimal-pad"
              value={time}
              onChangeText={(value) => setDraft((d) => ({ ...d, time: punctuateTypedTime(value, d.time), error: null }))}
              style={styles.time}
            />
            <Button label="Save" onPress={save} style={styles.save} />
          </View>
        </View>
        {error ? <ErrorBlock message={error} /> : null}
        <ButtonRow>
          {onCancel ? <Button label="Cancel" variant="secondary" onPress={onCancel} style={styles.button} /> : null}
          {swim.mine ? (
            event.posted ? null : (
              <Button label="Clear" variant="secondary" onPress={clear} style={styles.button} />
            )
          ) : (
            <Button label="No Show" variant="secondary" onPress={noShow} style={styles.button} />
          )}
          {swim.mine?.dq ? null : <Button label="DQ" variant="secondary" onPress={disqualify} style={styles.button} />}
        </ButtonRow>
      </View>
    </Panel>
  )
}

function makeStyles(c: ColorPalette) {
  const box = {
    backgroundColor: c.bgContainer,
    borderColor: c.border,
    borderRadius: radii.md,
    borderWidth: 1,
    color: c.text,
    fontVariant: ["tabular-nums" as const],
    textAlign: "right" as const,
  }
  return StyleSheet.create({
    lanes: { alignItems: "center", flexDirection: "row", flexWrap: "wrap", gap: 6 },
    lanesLabel: { color: c.textSecondary, fontSize: 15, fontWeight: "600", marginRight: 4 },
    lane: {
      alignItems: "center",
      backgroundColor: c.bgContainer,
      borderColor: c.border,
      borderRadius: radii.md,
      borderWidth: 1,
      height: 44,
      justifyContent: "center",
      minWidth: 44,
    },
    laneOn: { backgroundColor: c.primaryBg, borderColor: c.primary },
    laneText: { color: c.textSecondary, fontSize: 17, fontVariant: ["tabular-nums"], fontWeight: "600" },
    laneTextOn: { color: c.accent },
    pressed: { backgroundColor: c.bgHover },
    offline: { color: c.warningText, fontSize: 14 },
    rowEnd: { alignItems: "center", flexDirection: "row", gap: 8 },
    saving: { color: c.warningText, fontSize: 12 },
    mine: { color: c.text, fontSize: 16, fontVariant: ["tabular-nums"], fontWeight: "600" },
    form: { borderColor: c.primary },
    formHead: {
      alignItems: "center",
      borderBottomColor: c.borderSecondary,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: "row",
      gap: spacing.xs,
      minHeight: 48,
      paddingHorizontal: spacing.sm,
    },
    formEvent: { color: c.text, flex: 1, fontSize: 16, fontWeight: "600" },
    formHeat: { color: c.textSecondary, fontSize: 14, fontVariant: ["tabular-nums"] },
    formBody: { gap: spacing.sm, padding: spacing.sm },
    nameRow: { alignItems: "center", flexDirection: "row", gap: 8 },
    name: { color: c.text, flexShrink: 1, fontSize: 24, fontWeight: "700" },
    legs: { color: c.textSecondary, fontSize: 14, marginTop: 2 },
    splits: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
    split: { ...box, flexBasis: "22%", flexGrow: 1, fontSize: 16, height: 44, paddingHorizontal: 8 },
    timeRow: { flexDirection: "row", gap: spacing.xs },
    save: { height: 68, paddingHorizontal: spacing.md },
    time: { ...box, flex: 1, fontSize: 34, fontWeight: "700", height: 68, paddingHorizontal: spacing.sm },
    button: { flex: 1, minHeight: 50, paddingHorizontal: spacing.xs },
  })
}
