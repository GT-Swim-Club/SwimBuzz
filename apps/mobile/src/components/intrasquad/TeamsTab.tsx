import { useMemo, useState } from "react"
import { Alert, StyleSheet, Text, View } from "react-native"
import { formatPoints } from "@swimbuzz/shared"
import {
  balanceRelays,
  balanceSwimmers,
  projectedTotals,
  suggestChanges,
  teamName,
  teamsBalanced,
  type BalanceSwimmer,
} from "@swimbuzz/shared/intrasquad"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { usePalette } from "@swimbuzz/ui"
import { GroupLabel, Panel } from "../Panel"
import { Empty, RowIcon, SmallButton, Working, type RunProps } from "./ui"

const other = (team: number | null) => (team === 1 ? 2 : 1)

export function TeamsTab({ state, run, pending, buildingRelays, goTo }: RunProps) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const [balancing, setBalancing] = useState(false)
  const swimmers = useMemo(() => balanceSwimmers(state), [state])
  const totals = useMemo(() => projectedTotals(state), [state])
  const unassigned = swimmers.filter((s) => s.team == null)
  const suggestions = useMemo(
    () => (unassigned.length === 0 && !state.events.some((e) => e.posted) ? suggestChanges(swimmers, balanceRelays(state)) : []),
    [state, swimmers, unassigned.length]
  )
  const balanced = useMemo(() => teamsBalanced(swimmers, balanceRelays(state)), [state, swimmers])
  const names = new Map(state.swimmers.map((s) => [s.athleteId, s.name]))
  const teamOf = new Map(swimmers.map((s) => [s.id, s.team]))

  if (swimmers.length === 0) return <Empty action={{ label: "Go to Entries", onPress: () => goTo("entries") }}>No sign-ups yet.</Empty>

  /** What a change leaves: the points apart, and the women and men on each team when that changes. */
  function after(ids: string[], gap: number): string {
    const counts = ([["women", "F"], ["men", "M"]] as const).flatMap(([label, gender]) => {
      const count = (moved: boolean) =>
        ([1, 2] as const).map(
          (team) => swimmers.filter((s) => s.gender === gender && (moved && ids.includes(s.id) ? other(s.team) : s.team) === team).length
        )
      const [now, then] = [count(false), count(true)]
      return now[0] === then[0] ? [] : [`${then[0]}–${then[1]} ${label}`]
    })
    return [...counts, gap === 0 ? "Even points" : `${formatPoints(gap)} points apart`].join(" · ")
  }

  async function balance() {
    setBalancing(true)
    await run({ type: "balance" })
    setBalancing(false)
  }

  function clear() {
    Alert.alert(state.relays.length > 0 ? "Unassign everyone and remove their relays?" : "Unassign everyone?", undefined, [
      { text: "Cancel", style: "cancel" },
      { text: "Unassign", style: "destructive", onPress: () => void run({ type: "clearTeams" }) },
    ])
  }

  const assigned = swimmers.length - unassigned.length
  const busy = pending || balancing || buildingRelays

  const row = (s: BalanceSwimmer) => (
    <View key={s.id} style={styles.row}>
      <Text numberOfLines={1} style={styles.name}>
        {names.get(s.id)}
      </Text>
      <Text style={styles.points}>{formatPoints(s.points)}</Text>
      {s.team ? (
        <>
          <RowIcon
            icon="lock"
            label={s.locked ? "Unlock" : "Lock to Team"}
            active={s.locked}
            disabled={pending}
            onPress={() => void run({ type: "lockTeam", athleteId: s.id, locked: !s.locked })}
          />
          <RowIcon
            icon={s.team === 1 ? "arrowDown" : "arrowUp"}
            label={`Move to ${teamName(state, other(s.team))}`}
            disabled={pending}
            onPress={() => void run({ type: "setTeams", teams: [{ athleteId: s.id, team: other(s.team) }] })}
          />
        </>
      ) : (
        ([1, 2] as const).map((team) => (
          <SmallButton
            key={team}
            label={teamName(state, team)!}
            disabled={pending}
            onPress={() => void run({ type: "setTeams", teams: [{ athleteId: s.id, team }] })}
          />
        ))
      )}
    </View>
  )

  const subheading = (label: string, points: string) => (
    <View style={styles.subheading}>
      <Text style={styles.subheadingText}>{label}</Text>
      <Text style={styles.subheadingText}>{points}</Text>
    </View>
  )

  return (
    <View style={{ gap: spacing.md }}>
      {state.heatSheetFinal ? null : (
        <View style={styles.toolbar}>
          <SmallButton primary icon="play" label="Balance Teams" disabled={busy || balanced} onPress={() => void balance()} />
          {assigned > 0 ? <SmallButton icon="rotateCcw" label="Unassign" disabled={busy} onPress={clear} /> : null}
          <Text style={styles.how}>Balanced by gender, points, and entries per event</Text>
        </View>
      )}
      {balancing ? (
        <Working label="Balancing teams…" />
      ) : (
        <>
          {suggestions.length > 0 ? (
            <View>
              <GroupLabel>Suggested Changes</GroupLabel>
              <Panel>
                {suggestions.map((change, i) => (
                  <View key={change.ids.join()} style={[styles.suggestion, i > 0 && styles.divided]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name}>
                        {change.ids.length === 2
                          ? change.ids.map((id) => names.get(id)).join(" ⇄ ")
                          : `${names.get(change.ids[0]!)} → ${teamName(state, other(teamOf.get(change.ids[0]!) ?? null))}`}
                      </Text>
                      <Text style={styles.after}>{after(change.ids, change.gap)}</Text>
                    </View>
                    <SmallButton
                      label={change.ids.length === 2 ? "Swap" : "Move"}
                      disabled={pending}
                      onPress={() =>
                        void run({
                          type: "setTeams",
                          teams: change.ids.map((id) => ({ athleteId: id, team: other(teamOf.get(id) ?? null) })),
                        })
                      }
                    />
                  </View>
                ))}
              </Panel>
            </View>
          ) : null}

          {unassigned.length > 0 ? (
            <View>
              <GroupLabel>{`Unassigned · ${unassigned.length}`}</GroupLabel>
              <Panel>{unassigned.map(row)}</Panel>
            </View>
          ) : null}

          {(assigned > 0 ? ([1, 2] as const) : []).map((team) => {
            const members = swimmers.filter((s) => s.team === team)
            const groups = [
              { label: "Women", rows: members.filter((s) => s.gender === "F"), points: totals.women[team - 1]! },
              { label: "Men", rows: members.filter((s) => s.gender === "M"), points: totals.men[team - 1]! },
            ]
            return (
              <Panel key={team}>
                <View style={styles.teamHead}>
                  <Text accessibilityRole="header" numberOfLines={1} style={styles.teamName}>
                    {teamName(state, team)}
                  </Text>
                  <Text style={styles.points}>
                    {members.length} {members.length === 1 ? "swimmer" : "swimmers"}
                  </Text>
                  <Text style={styles.total}>{formatPoints(totals.combined[team - 1]!)}</Text>
                </View>
                {groups.map(({ label, rows, points }) =>
                  rows.length > 0 ? (
                    <View key={label}>
                      {subheading(`${label} · ${rows.length}`, points > 0 ? formatPoints(points) : "")}
                      {[...rows].sort((a, b) => b.points - a.points).map(row)}
                    </View>
                  ) : null
                )}
                {totals.relays.some((points) => points > 0) ? subheading("Relays", formatPoints(totals.relays[team - 1]!)) : null}
              </Panel>
            )
          })}
        </>
      )}
    </View>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    toolbar: { alignItems: "center", flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
    how: { color: c.textSecondary, fontSize: 13, width: "100%" },
    row: {
      alignItems: "center",
      borderTopColor: c.borderSecondary,
      borderTopWidth: StyleSheet.hairlineWidth,
      flexDirection: "row",
      gap: 4,
      minHeight: 44,
      paddingLeft: spacing.sm,
      paddingRight: 6,
    },
    divided: { borderTopColor: c.borderSecondary, borderTopWidth: StyleSheet.hairlineWidth },
    name: { color: c.text, flex: 1, fontSize: 15, fontWeight: "500" },
    points: { color: c.textSecondary, fontSize: 14, fontVariant: ["tabular-nums"] },
    suggestion: { alignItems: "center", flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.sm, paddingVertical: 10 },
    after: { color: c.textSecondary, fontSize: 13, fontVariant: ["tabular-nums"], marginTop: 2 },
    teamHead: { alignItems: "baseline", flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
    teamName: { color: c.text, flex: 1, fontSize: 18, fontWeight: "700" },
    total: { color: c.accent, fontSize: 18, fontVariant: ["tabular-nums"], fontWeight: "700" },
    subheading: {
      backgroundColor: c.fillSecondary,
      borderTopColor: c.borderSecondary,
      borderTopWidth: StyleSheet.hairlineWidth,
      flexDirection: "row",
      justifyContent: "space-between",
      paddingHorizontal: spacing.sm,
      paddingVertical: 6,
    },
    subheadingText: { color: c.textSecondary, fontSize: 13, fontVariant: ["tabular-nums"], fontWeight: "600" },
  })
}
