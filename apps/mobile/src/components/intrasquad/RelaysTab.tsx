import { useEffect, useMemo, useState } from "react"
import { Alert, Pressable, StyleSheet, Text, View } from "react-native"
import { INTRASQUAD_RELAY_MIN, parseTypedTime, type IntrasquadEventItem } from "@swimbuzz/shared"
import {
  enteredLegTimes,
  eventHappens,
  legCandidates,
  lineupChanged,
  lineupProblem,
  MAX_RELAYS,
  relayPool,
  relaysFor,
  roughRelayTimes,
  savedLineup,
  savedRelays,
  savedRelaysKey,
  teamName,
  timedLineup,
  toRelaySet,
  unbuiltRelays,
} from "@swimbuzz/shared/intrasquad"
import {
  formatLegTime,
  lineupTeamsOf,
  RELAY_LETTERS,
  replaceLeg,
  setLegTime,
  type LineupTeam,
  type RelayResult,
} from "@swimbuzz/shared/relay-lineup"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { BottomSheet, Button, SheetPresence, TextField, usePalette } from "@swimbuzz/ui"
import { useQuery } from "@tanstack/react-query"
import { buildLineup, fetchRelays } from "../../lib/intrasquad-run"
import { Panel, PanelRow } from "../Panel"
import { Empty, EventTitle, RowIcon, SmallButton, TeamPillFor, Working, type RunProps } from "./ui"

const TEAMS = [1, 2] as const
const alertFailure = (message: string) => Alert.alert("Could not build relays", message)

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
      <View style={buildingRelays ? { display: "none" } : { gap: spacing.md }}>
        {relays.map((event) => (
          <RelayEvent key={event.id} {...props} event={event} />
        ))}
      </View>
    </View>
  )
}

/** One relay event: both teams' relays. */
function RelayEvent({ event, ...props }: RunProps & { event: IntrasquadEventItem }) {
  const { state } = props
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const ids = TEAMS.flatMap((team) => relayPool(state, event, team).pool.map((s) => s.athleteId)).sort()
  const { data: times, error } = useQuery({
    queryKey: ["intrasquad-relay-times", state.meetId, event.id, ids.join(), enteredLegTimes(state, event)] as const,
    queryFn: () => fetchRelays(state, event, ids, 1),
    staleTime: Infinity,
    // For going between tabs, not for next time the app opens.
    gcTime: 10 * 60_000,
    meta: { persist: false },
  })
  // Without them everyone reads NT, so relays can still be put together by hand.
  const loaded: RelayResult | null =
    times ?? (error ? { relay: event.event, course: state.course, teams: [], strokeTimes: {} } : null)
  return (
    <Panel>
      <EventTitle event={event} />
      {error ? <Text style={styles.error}>{error.message}</Text> : null}
      {TEAMS.map((team) => (
        <TeamRelays
          // Saved relays replace what was being edited.
          key={`${team}-${savedRelaysKey(state, event, team)}-${loaded ? "" : "loading"}`}
          {...props}
          event={event}
          team={team}
          times={loaded ?? roughRelayTimes(state, event)}
          loading={!loaded}
        />
      ))}
    </Panel>
  )
}

type Spot = { letter: string; index: number }

/** One team's relays in one event. Tap a leg to change its swimmer or time. */
function TeamRelays({
  state,
  run,
  pending,
  event,
  team,
  times,
  loading,
}: RunProps & { event: IntrasquadEventItem; team: 1 | 2; times: RelayResult; loading: boolean }) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const { pool, signedUp } = relayPool(state, event, team)
  const poolIds = new Set(pool.map((s) => s.athleteId))
  const saved = savedRelays(state, event, team)
  const timed = (lineup: LineupTeam[]) => timedLineup(state, event, team, times, lineup)
  const [result, setResult] = useState<RelayResult>(() => timed(savedLineup(state, event, team)))
  const [editing, setEditing] = useState<Spot | null>(null)
  const [building, setBuilding] = useState(false)
  const lineup = lineupTeamsOf(result)
  const dirty = !loading && lineupChanged(state, event, team, result)
  const busy = building || pending || loading
  const final = state.heatSheetFinal

  /** As many relays as sign-ups fill, or one from the whole team when too few signed up. */
  async function build() {
    setBuilding(true)
    try {
      const from = signedUp.length >= INTRASQUAD_RELAY_MIN ? signedUp : pool
      const count = Math.min(MAX_RELAYS, Math.max(1, relaysFor(signedUp.length)))
      const relays = toRelaySet(await buildLineup(state, event, from.map((s) => s.athleteId), count))
      await run({ type: "saveRelays", sets: [{ eventId: event.id, team, relays }] })
    } catch (err) {
      alertFailure(err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setBuilding(false)
    }
  }

  function save() {
    const problem = lineupProblem(state, event, team, result)
    if (problem) return Alert.alert(problem)
    void run({ type: "saveRelays", sets: [{ eventId: event.id, team, relays: toRelaySet(lineup) }] })
  }

  return (
    <View style={styles.team}>
      <View style={styles.teamHead}>
        <TeamPillFor settings={state.settings} team={team} />
        <Text style={styles.count}>{signedUp.length} signed up</Text>
        {final ? null : <SmallButton label="Build" busy={building} disabled={busy || pool.length < 4} onPress={() => void build()} />}
        {dirty ? <SmallButton label="Save" primary disabled={busy} onPress={save} /> : null}
      </View>
      {result.teams.map((relay) => (
        <View key={relay.letter} style={[styles.relay, loading && styles.loading]}>
          <View style={styles.relayHead}>
            <Text numberOfLines={1} style={styles.relayName}>
              {teamName(state, team)} {relay.letter}
            </Text>
            <Text style={styles.total}>
              {formatLegTime(loading ? saved.find((s) => s.letter === relay.letter)?.seedMs || null : relay.totalMs)}
            </Text>
            {final ? null : (
              <RowIcon
                icon="x"
                label="Remove Relay"
                disabled={busy}
                onPress={() =>
                  setResult(timed(lineup.filter((t) => t.letter !== relay.letter).map((t, i) => ({ ...t, letter: RELAY_LETTERS[i]! }))))
                }
              />
            )}
          </View>
          {relay.legs.map((leg, index) => {
            const gone = !poolIds.has(leg.athleteId)
            return (
              <Pressable
                key={leg.athleteId}
                accessibilityRole="button"
                accessibilityHint="Changes the swimmer or time"
                disabled={busy}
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
                    {leg.unofficial && !leg.custom ? "*" : ""}
                    {formatLegTime(leg.timeMs)}
                  </Text>
                  {leg.custom || leg.signup || leg.relaySplit ? (
                    <Text style={styles.legEvent}>{leg.custom ? "Custom time" : leg.signup ? "Sign-up time" : "Relay split"}</Text>
                  ) : null}
                </View>
              </Pressable>
            )
          })}
        </View>
      ))}
      <SheetPresence open={editing != null}>
        {editing ? (
          <LegSheet
            leg={result.teams.find((t) => t.letter === editing.letter)?.legs[editing.index]}
            candidates={legCandidates(state, event, team, result, editing.letter, editing.index)}
            onTime={(timeMs) => {
              setResult((current) => setLegTime(current, editing.letter, editing.index, timeMs))
              setEditing(null)
            }}
            onPick={(athlete) => {
              setResult((current) =>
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
    error: { color: c.error, fontSize: 13, paddingBottom: spacing.xs, paddingHorizontal: spacing.sm },
    team: { borderTopColor: c.borderSecondary, borderTopWidth: StyleSheet.hairlineWidth, gap: spacing.xs, padding: spacing.sm },
    teamHead: { alignItems: "center", flexDirection: "row", gap: spacing.xs, minHeight: 34 },
    count: { color: c.textTertiary, flex: 1, fontSize: 14 },
    relay: { borderColor: c.borderSecondary, borderRadius: 10, borderWidth: 1, overflow: "hidden" },
    loading: { opacity: 0.6 },
    relayHead: { alignItems: "center", flexDirection: "row", gap: 4, minHeight: 42, paddingLeft: spacing.sm, paddingRight: 6 },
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
