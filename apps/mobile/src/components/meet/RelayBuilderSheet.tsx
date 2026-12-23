import { useMemo, useState } from "react"
import { Alert, StyleSheet, Text, View } from "react-native"
import { formatTime, RELAY_SWIM_EVENTS } from "@swimbuzz/shared"
import { BottomSheet, Button, Muted, usePalette } from "@swimbuzz/ui"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { api } from "../../lib/api"
import { FormGroup, FormRow } from "../FormRows"
import { choiceSection } from "../HeaderMenu"
import { Panel } from "../Panel"
import { TextToggle } from "../TextToggle"

type RelayGender = "F" | "M" | "X"

const GENDERS: ReadonlyArray<{ value: RelayGender; label: string }> = [
  { value: "F", label: "Women" },
  { value: "M", label: "Men" },
  { value: "X", label: "Mixed" },
]

type Team = Record<string, unknown>
type Leg = Record<string, unknown>
/** Suggestions with the event and gender they were built for, so publishing can't mix them up. */
type Result = { event: string; gender: RelayGender; teams: Team[] }

const teamLetter = (team: Team, index: number) => String(team.letter ?? String.fromCharCode(65 + index))
const teamLegs = (team: Team): Leg[] => (Array.isArray(team.legs) ? (team.legs as Leg[]) : [])

/** Staff: suggest the fastest lineups for a relay from SwimCloud times, and publish the ones to swim. */
export function RelayBuilderSheet({
  meetId,
  course,
  onClose,
  onSaved,
}: {
  meetId: string
  course: string
  onClose: () => void
  onSaved: () => Promise<unknown>
}) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const [event, setEvent] = useState<string>("200 Free Relay")
  const [gender, setGender] = useState<RelayGender>("F")
  const [result, setResult] = useState<Result | null>(null)
  const [loading, setLoading] = useState(false)
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [published, setPublished] = useState<ReadonlySet<string>>(new Set())

  function reset() {
    setResult(null)
    setPublished(new Set())
  }

  async function suggest() {
    setLoading(true)
    reset()
    try {
      const data = await api.optimalRelays({ meetId, relayEvent: event, course, gender, relayCount: 3 })
      const teams = Array.isArray(data.teams) ? (data.teams as Team[]) : Array.isArray(data) ? (data as Team[]) : []
      setResult({ event, gender, teams })
    } catch (err) {
      Alert.alert("Could not build relays", err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setLoading(false)
    }
  }

  async function publish(team: Team, index: number, built: Result) {
    const letter = teamLetter(team, index)
    const legs = teamLegs(team)
      .map((leg, legIndex) => ({ leg: legIndex + 1, athleteId: String(leg.athleteId ?? "").trim() }))
      .filter((leg) => leg.athleteId)
    if (legs.length !== 4) {
      Alert.alert("Cannot save relay", "A relay must contain four athletes.")
      return
    }
    setSavingKey(letter)
    try {
      await api.saveRelayTeam(meetId, {
        event: built.event,
        gender: built.gender,
        relayLetter: letter,
        relayRound: "",
        ...(typeof team.totalMs === "number" ? { seedTime: formatTime(team.totalMs) } : {}),
        legs,
      })
      await onSaved()
      setPublished((prev) => new Set(prev).add(letter))
    } catch (err) {
      Alert.alert("Could not save relay", err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setSavingKey(null)
    }
  }

  return (
    <BottomSheet visible scroll={result !== null} dismissible={!savingKey} onClose={onClose} title="Relay builder">
        <FormGroup>
          <FormRow
            first
            icon="stopwatch"
            label="Relay"
            value={event.replace(/ Relay$/, "")}
            menu={
              loading
                ? undefined
                : [
                    choiceSection(
                      RELAY_SWIM_EVENTS.map((option) => ({ value: option, label: option.replace(/ Relay$/, "") })),
                      event,
                      (option) => {
                        setEvent(option)
                        reset()
                      }
                    ),
                  ]
            }
          />
        </FormGroup>
        <TextToggle
          options={GENDERS}
          value={gender}
          onChange={(next) => {
            if (loading) return
            setGender(next)
            reset()
          }}
          style={{ marginBottom: spacing.sm }}
        />
        <Button label="Suggest fastest relays" loading={loading} onPress={() => void suggest()} />

        {result && result.teams.length === 0 ? (
          <Muted style={styles.none}>Not enough athletes for this relay.</Muted>
        ) : null}
        {result?.teams.map((team, index) => {
          const letter = teamLetter(team, index)
          const done = published.has(letter)
          return (
            <Panel key={letter} style={styles.team}>
              <View style={styles.teamHeader}>
                <Text style={styles.teamName}>{`${letter} Relay`}</Text>
                <Text style={styles.total}>{typeof team.totalMs === "number" ? formatTime(team.totalMs) : "NT"}</Text>
              </View>
              {teamLegs(team).map((leg, legIndex) => (
                <View key={legIndex} style={styles.leg}>
                  <Text style={styles.legNumber}>{legIndex + 1}</Text>
                  <Text numberOfLines={1} style={styles.legName}>
                    {String(leg.name ?? leg.athleteId ?? "")}
                  </Text>
                  <Text style={styles.legTime}>
                    {/* An unofficial (intrasquad) leg time is marked "*". */}
                    {typeof leg.timeMs === "number"
                      ? `${leg.unofficial === true ? "*" : ""}${formatTime(leg.timeMs)}`
                      : "NT"}
                  </Text>
                </View>
              ))}
              <View style={styles.teamFooter}>
                <Button
                  label={done ? "Published" : `Publish ${letter} relay`}
                  variant="secondary"
                  loading={savingKey === letter}
                  disabled={done || (savingKey !== null && savingKey !== letter)}
                  onPress={() => void publish(team, index, result)}
                />
              </View>
            </Panel>
          )
        })}
    </BottomSheet>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    none: { marginTop: spacing.md, textAlign: "center" },
    team: { marginTop: spacing.sm },
    teamHeader: {
      alignItems: "baseline",
      flexDirection: "row",
      justifyContent: "space-between",
      paddingHorizontal: spacing.sm,
      paddingTop: spacing.sm,
    },
    teamName: { color: c.text, fontSize: 16, fontWeight: "700" },
    total: { color: c.accent, fontSize: 16, fontVariant: ["tabular-nums"], fontWeight: "700" },
    leg: { alignItems: "center", flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.sm, paddingTop: 6 },
    legNumber: { color: c.textTertiary, fontSize: 13, fontVariant: ["tabular-nums"], width: 12 },
    legName: { color: c.text, flex: 1, fontSize: 15 },
    legTime: { color: c.textSecondary, fontSize: 14, fontVariant: ["tabular-nums"] },
    teamFooter: { padding: spacing.sm },
  })
}
