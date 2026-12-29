import { useEffect, useMemo, useState } from "react"
import { Alert, Pressable, StyleSheet, Text, View } from "react-native"
import { INTRASQUAD_RELAY_MIN, intrasquadEventName, parseTypedTime, type IntrasquadEventItem, type IntrasquadState } from "@swimbuzz/shared"
import {
  enteredLegTimes,
  eventHappens,
  legCandidates,
  lineupChanged,
  lineupProblem,
  relayPool,
  relaysFor,
  relaysLocked,
  relaysOptimal,
  roughRelayTimes,
  savedLineup,
  savedRelays,
  savedRelaysKey,
  teamName,
  timedLineup,
  toRelaySet,
  unbuiltRelays,
  type RelayLineup,
} from "@swimbuzz/shared/intrasquad"
import {
  formatLegTime,
  lineupTeamsOf,
  replaceLeg,
  setLegTime,
  type RelayResult,
} from "@swimbuzz/shared/relay-lineup"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { BottomSheet, Button, SheetPresence, TextField, usePalette } from "@swimbuzz/ui"
import { useQuery } from "@tanstack/react-query"
import { buildLineup, fetchRelays } from "../../lib/intrasquad-run"
import { Panel, PanelRow } from "../Panel"
import { Empty, EventBadge, SmallButton, Working, type RunProps } from "./ui"

const TEAMS = [1, 2] as const
const alertFailure = (message: string) => Alert.alert("Could not build relays", message)

/** The fastest relays from these swimmers, with their leg times. */
function useRelays(state: IntrasquadState, event: IntrasquadEventItem, athleteIds: string[], relayCount: number) {
  const ids = [...athleteIds].sort()
  return useQuery({
    queryKey: ["intrasquad-relay-times", state.meetId, event.id, relayCount, ids.join(), enteredLegTimes(state, event)] as const,
    queryFn: () => fetchRelays(state, event, ids, relayCount),
    enabled: relayCount > 0,
    staleTime: Infinity,
    // For going between tabs, not for next time the app opens.
    gcTime: 10 * 60_000,
    meta: { persist: false },
  })
}

export function RelaysTab(props: RunProps) {
  const { state, pending, buildRelays, buildingRelays, goTo } = props
  const relays = state.events.filter((e) => e.isRelay && eventHappens(state, e))
  if (relays.length === 0) return <Empty>{`No relays with ${INTRASQUAD_RELAY_MIN} sign-ups yet.`}</Empty>
  if (!state.swimmers.some((s) => s.team)) {
    return <Empty action={{ label: "Go to Teams", onPress: () => goTo("teams") }}>Make teams first.</Empty>
  }
  async function buildAll() {
    const error = await buildRelays()
    if (error) alertFailure(error)
  }
  return (
    <View style={{ gap: spacing.md }}>
      {unbuiltRelays(state).length > 0 && !state.heatSheetFinal ? (
        <Button label="Build All" disabled={buildingRelays || pending} onPress={() => void buildAll()} />
      ) : null}
      {buildingRelays ? <Working label="Building relays…" /> : null}
      {/* Hidden, not removed: relays being edited keep their changes. */}
      <View style={buildingRelays ? { display: "none" } : { gap: spacing.lg }}>
        {relays.map((event) => (
          <RelayEvent key={event.id} {...props} event={event} />
        ))}
      </View>
    </View>
  )
}

/** One team's relays in an event with any unsaved changes, and the fastest ones their sign-ups can make. */
function useTeamLineup(state: IntrasquadState, event: IntrasquadEventItem, team: 1 | 2, times: RelayResult, loading: boolean) {
  // Saved relays replace what was being edited.
  const key = `${team}-${savedRelaysKey(state, event, team)}-${loading}`
  const [edit, setEdit] = useState<{ key: string; result: RelayResult } | null>(null)
  const locked = relaysLocked(state, event, team)
  const result = edit?.key === key && !locked ? edit.result : timedLineup(state, event, team, times, savedLineup(state, event, team))

  const ids = relayPool(state, event, team).signedUp.map((s) => s.athleteId)
  /** As many relays as the sign-ups fill. */
  const relayCount = state.heatSheetFinal ? 0 : relaysFor(ids.length)
  const { data, isPending } = useRelays(state, event, ids, relayCount)
  const best = data ? lineupTeamsOf(data) : null
  return {
    team,
    key,
    locked,
    result,
    change: (update: (current: RelayResult) => RelayResult) =>
      setEdit((prev) => ({ key, result: update(prev?.key === key ? prev.result : result) })),
    reset: () => setEdit(null),
    dirty: !loading && !locked && lineupChanged(state, event, team, result),
    relayCount,
    finding: relayCount > 0 && isPending,
    optimal: relayCount === 0 || (best != null && relaysOptimal(result, best)),
    fastest: async () => best ?? (await buildLineup(state, event, ids, relayCount)),
  }
}

type TeamLineup = ReturnType<typeof useTeamLineup>

/** One relay event: both teams' relays. */
function RelayEvent({ event, ...props }: RunProps & { event: IntrasquadEventItem }) {
  const { state, run, pending } = props
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const ids = TEAMS.flatMap((team) => relayPool(state, event, team).pool.map((s) => s.athleteId))
  const { data, error } = useRelays(state, event, ids, 1)
  // Without them everyone reads NT, so relays can still be put together by hand.
  const loaded: RelayResult | null =
    data ?? (error ? { relay: event.event, course: state.course, teams: [], strokeTimes: {} } : null)
  const times = loaded ?? roughRelayTimes(state, event)
  const one = useTeamLineup(state, event, 1, times, !loaded)
  const two = useTeamLineup(state, event, 2, times, !loaded)
  const teams = [one, two]
  const [optimizing, setOptimizing] = useState<1 | 2 | null>(null)
  const busy = optimizing != null || pending || !loaded

  async function saveTeam(team: TeamLineup, lineup: RelayLineup[]) {
    const saved = await run({ type: "saveRelays", sets: [{ eventId: event.id, team: team.team, relays: toRelaySet(lineup) }] })
    // Relays saved as they already were don't replace what was being edited.
    if (saved) team.reset()
  }

  async function optimize(team: TeamLineup) {
    setOptimizing(team.team)
    try {
      await saveTeam(team, await team.fastest())
    } catch (err) {
      Alert.alert("Could not optimize relays", err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setOptimizing(null)
    }
  }

  function save(team: TeamLineup) {
    const problem = lineupProblem(state, event, team.team, team.result)
    if (problem) return Alert.alert(problem)
    void saveTeam(team, lineupTeamsOf(team.result))
  }

  /** A team's buttons, on its own side of the header. */
  const actions = (team: TeamLineup, side: "row" | "row-reverse") => (
    <View style={[styles.actions, { flexDirection: side }]}>
      {team.relayCount > 0 ? (
        <SmallButton
          label={`Optimize ${teamName(state, team.team)}`}
          busy={optimizing === team.team}
          disabled={busy || team.finding || team.optimal}
          onPress={() => void optimize(team)}
        />
      ) : null}
      {team.dirty ? <SmallButton label="Save" primary disabled={busy} onPress={() => save(team)} /> : null}
    </View>
  )

  return (
    <View style={{ gap: spacing.sm }}>
      <Panel style={styles.header}>
        <View style={styles.title}>
          <EventBadge number={event.number} />
          <Text numberOfLines={1} accessibilityRole="header" style={styles.relayTitle}>
            {intrasquadEventName(event)}
          </Text>
        </View>
        {teams.some((t) => t.relayCount > 0 || t.dirty) ? (
          <View style={styles.sides}>
            {actions(one, "row")}
            {actions(two, "row-reverse")}
          </View>
        ) : null}
      </Panel>
      {error ? <Text style={styles.error}>{error.message}</Text> : null}
      {teams.map(({ team, key, locked, result, change }) => (
        <TeamRelays key={key} state={state} event={event} team={team} result={result} onChange={change} loading={!loaded} busy={busy} locked={locked} />
      ))}
    </View>
  )
}

type Spot = { letter: string; index: number }

/** One team's relays in one event. Tap a leg to change its swimmer or time. */
function TeamRelays({
  state,
  event,
  team,
  result,
  onChange,
  loading,
  busy,
  locked,
}: {
  state: IntrasquadState
  event: IntrasquadEventItem
  team: 1 | 2
  result: RelayResult
  onChange: (update: (current: RelayResult) => RelayResult) => void
  loading: boolean
  busy: boolean
  /** Set, only to look at (see relaysLocked). */
  locked: boolean
}) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const { pool, signedUp } = relayPool(state, event, team)
  const poolIds = new Set(pool.map((s) => s.athleteId))
  const saved = savedRelays(state, event, team)
  const [editing, setEditing] = useState<Spot | null>(null)

  return (
    <View style={styles.team}>
      {result.teams.length === 0 ? (
        <Panel>
          <View style={styles.relayHead}>
            <Text numberOfLines={1} style={styles.relayName}>
              {teamName(state, team)}
            </Text>
            <Text style={styles.count}>{signedUp.length} signed up</Text>
          </View>
        </Panel>
      ) : null}
      {result.teams.map((relay) => (
        <Panel key={relay.letter} style={loading && styles.loading}>
          <View style={styles.relayHead}>
            <Text numberOfLines={1} style={styles.relayName}>
              {teamName(state, team)} {relay.letter}
            </Text>
            <Text style={styles.total}>
              {formatLegTime(loading ? saved.find((s) => s.letter === relay.letter)?.seedMs || null : relay.totalMs)}
            </Text>
          </View>
          {relay.legs.map((leg, index) => {
            const gone = !poolIds.has(leg.athleteId)
            return (
              <Pressable
                key={leg.athleteId}
                accessibilityRole={locked ? "text" : "button"}
                accessibilityHint={locked ? undefined : "Changes the swimmer or time"}
                disabled={busy || locked}
                onPress={() => setEditing({ letter: relay.letter, index })}
                style={({ pressed }) => [styles.leg, pressed && styles.pressed]}
              >
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={[styles.legName, gone && styles.bad]}>
                    {leg.name}
                  </Text>
                  <Text style={styles.legEvent}>
                    {leg.event}
                    {gone ? <Text style={styles.bad}> · Scratched</Text> : null}
                  </Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={[styles.legTime, leg.timeMs == null && styles.bad]}>
                    {formatLegTime(leg.timeMs)}
                  </Text>
                  {leg.custom || leg.signup || leg.relaySplit ? (
                    <Text style={styles.legEvent}>{leg.custom ? "Custom time" : leg.signup ? "Sign-up time" : "Relay split"}</Text>
                  ) : null}
                </View>
              </Pressable>
            )
          })}
        </Panel>
      ))}
      <SheetPresence open={editing != null && !locked}>
        {editing && !locked ? (
          <LegSheet
            leg={result.teams.find((t) => t.letter === editing.letter)?.legs[editing.index]}
            candidates={legCandidates(state, event, team, result, editing.letter, editing.index)}
            onTime={(timeMs) => {
              onChange((current) => setLegTime(current, editing.letter, editing.index, timeMs))
              setEditing(null)
            }}
            onPick={(athlete) => {
              onChange((current) =>
                replaceLeg(current, editing.letter, editing.index, { athleteId: athlete.id, name: athlete.name, gender: athlete.gender })
              )
              setEditing(null)
            }}
            onClose={() => setEditing(null)}
          />
        ) : null}
      </SheetPresence>
    </View>
  )
}

/** One leg: type a time for its swimmer, or put someone else on it. */
function LegSheet({
  leg,
  candidates,
  onTime,
  onPick,
  onClose,
}: {
  leg: RelayResult["teams"][number]["legs"][number] | undefined
  candidates: ReturnType<typeof legCandidates>
  onTime: (timeMs: number) => void
  onPick: (athlete: (typeof candidates)[number]["athlete"]) => void
  onClose: () => void
}) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const [time, setTime] = useState("")
  useEffect(() => setTime(leg?.timeMs != null ? formatLegTime(leg.timeMs) : ""), [leg?.athleteId, leg?.timeMs])
  const ms = parseTypedTime(time)
  return (
    <BottomSheet visible scroll onClose={onClose} title={leg?.name}>
      <View style={styles.timeRow}>
        <Text style={styles.timeLabel}>{leg?.event}</Text>
        <View style={styles.inputWrap}><TextField
          accessibilityLabel="Time"
          placeholder="Time"
          keyboardType="numbers-and-punctuation"
          value={time}
          onChangeText={setTime}
          style={styles.timeInput}
        /></View>
        <SmallButton label="Set" primary disabled={ms == null || ms === leg?.timeMs} onPress={() => ms != null && onTime(ms)} />
      </View>
      <Panel>
        {candidates.map(({ athlete, timeMs, place }, i) => (
          <PanelRow
            key={athlete.id}
            first={i === 0}
            title={athlete.name}
            subtitle={place ?? undefined}
            chevron={false}
            onPress={() => onPick(athlete)}
            right={<Text style={styles.legTime}>{formatLegTime(timeMs)}</Text>}
          />
        ))}
      </Panel>
    </BottomSheet>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    error: { color: c.error, fontSize: 13, paddingHorizontal: spacing.sm },
    header: { gap: spacing.xs, padding: spacing.sm },
    title: { alignItems: "center", flexDirection: "row", gap: spacing.xs, justifyContent: "center" },
    relayTitle: { color: c.text, flexShrink: 1, fontSize: 16, fontWeight: "600" },
    sides: { flexDirection: "row", gap: spacing.xs, justifyContent: "space-between" },
    actions: { flexShrink: 1, flexWrap: "wrap", gap: spacing.xs },
    team: { gap: spacing.sm },
    count: { color: c.textTertiary, fontSize: 14 },
    loading: { opacity: 0.6 },
    relayHead: { alignItems: "center", flexDirection: "row", gap: 4, minHeight: 42, paddingHorizontal: spacing.sm },
    relayName: { color: c.text, flex: 1, fontSize: 15, fontWeight: "600" },
    total: { color: c.text, fontSize: 15, fontVariant: ["tabular-nums"], fontWeight: "600" },
    leg: {
      alignItems: "center",
      borderTopColor: c.borderSecondary,
      borderTopWidth: StyleSheet.hairlineWidth,
      flexDirection: "row",
      gap: spacing.sm,
      paddingHorizontal: spacing.sm,
      paddingVertical: 8,
    },
    pressed: { backgroundColor: c.bgHover },
    legName: { color: c.text, fontSize: 15, fontWeight: "500" },
    legEvent: { color: c.textSecondary, fontSize: 12, marginTop: 1 },
    legTime: { color: c.text, fontSize: 15, fontVariant: ["tabular-nums"] },
    bad: { color: c.error },
    timeRow: { alignItems: "center", flexDirection: "row", gap: spacing.sm, marginBottom: spacing.sm },
    timeLabel: { color: c.textSecondary, flex: 1, fontSize: 15 },
    timeInput: { minWidth: 110, textAlign: "right" },
    // TextField leaves room below for a form, which sets it too high in a row.
    inputWrap: { marginBottom: -spacing.sm },
  })
}
