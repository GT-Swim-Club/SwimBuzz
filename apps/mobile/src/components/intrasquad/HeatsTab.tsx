import { Fragment, useMemo, useState } from "react"
import { Alert, Pressable, StyleSheet, Text, View } from "react-native"
import {
  BREAK_MINUTES,
  entryTime,
  eventLanes,
  heatCount,
  orderInput,
  SHORT_REST_MINUTES,
  shortRests,
  suggestBreaks,
  swumEvents,
} from "@swimbuzz/shared/intrasquad"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { Button, usePalette } from "@swimbuzz/ui"
import { INTRASQUAD_SHEETS, type IntrasquadSheet } from "../../lib/intrasquad-pdf"
import { GroupLabel, Panel } from "../Panel"
import { Empty, EventTitle, RowIcon, SmallButton, TeamPillFor, Working, type RunProps } from "./ui"

type Spot = { eventId: string; heat: number; lane: number }

export function HeatsTab({
  state,
  run,
  pending,
  saving,
  goTo,
  openSheet,
  openingSheet,
}: RunProps & { openSheet: (kind: IntrasquadSheet) => void; openingSheet: IntrasquadSheet | null }) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const [picked, setPicked] = useState<Spot | null>(null)
  const [ordering, setOrdering] = useState(false)
  const { rest, breaks } = useMemo(() => {
    const order = orderInput(state)
    return { rest: shortRests(order), breaks: suggestBreaks(order) }
  }, [state])
  const events = useMemo(
    () =>
      swumEvents(state).map((event) => {
        const rows = eventLanes(state, event)
        return { event, rows, heats: heatCount(state, event, rows) }
      }),
    [state]
  )
  if (!events.some((e) => e.rows.length > 0)) {
    return <Empty action={{ label: "Go to Entries", onPress: () => goTo("entries") }}>No entries yet.</Empty>
  }

  async function makeOrder() {
    setPicked(null)
    setOrdering(true)
    await run({ type: "makeOrder" })
    setOrdering(false)
  }

  if (ordering) return <Working label="Making event order…" />
  if (!state.eventsOrdered) {
    return (
      <Button
        label="Make Event Order"
        disabled={pending}
        onPress={() =>
          state.settings.signupsOpen
            ? Alert.alert("Close sign-ups and make the event order?", undefined, [
                { text: "Cancel", style: "cancel" },
                { text: "Make Order", onPress: () => void makeOrder() },
              ])
            : void makeOrder()
        }
      />
    )
  }
  const shown = events.filter(({ heats }) => heats > 0)
  const names = new Map(state.swimmers.map((s) => [s.athleteId, s.name]))
  const started = state.lanes.some((l) => l.watchMs.length > 0 || l.status)
  const final = state.heatSheetFinal
  const sheets: IntrasquadSheet[] = state.settings.phoneTiming ? ["psych", "heats"] : ["psych", "heats", "timers"]

  /** First tap picks a swimmer up, the second puts them down. */
  function tap(spot: Spot, filled: boolean) {
    if (!picked || picked.eventId !== spot.eventId) return setPicked(filled ? spot : null)
    setPicked(null)
    if (picked.heat === spot.heat && picked.lane === spot.lane) return
    void run({ type: "moveLane", eventId: spot.eventId, from: picked, to: spot })
  }

  return (
    <View style={{ gap: spacing.md }}>
      <View style={styles.sheets}>
        {sheets.map((kind) => (
          <SmallButton
            key={kind}
            label={INTRASQUAD_SHEETS[kind]}
            busy={openingSheet === kind}
            // The sheet comes from what's saved.
            disabled={saving || openingSheet != null}
            onPress={() => openSheet(kind)}
          />
        ))}
        {final ? null : <SmallButton label="Remake Event Order" disabled={pending} onPress={() => void makeOrder()} />}
        {final && !started ? (
          <SmallButton label="Reopen Heats" disabled={pending} onPress={() => void run({ type: "finalizeHeats", final: false })} />
        ) : null}
      </View>
      {final ? null : (
        <Button
          label="Finalize Heat Sheet"
          disabled={pending}
          onPress={() =>
            Alert.alert("Finalize and post the heat sheet?", undefined, [
              { text: "Cancel", style: "cancel" },
              { text: "Finalize", onPress: () => void run({ type: "finalizeHeats", final: true }) },
            ])
          }
        />
      )}

      {rest.length > 0 && !started ? (
        <Text style={styles.rest}>
          Under {SHORT_REST_MINUTES} min rest:{" "}
          <Text style={{ color: c.warningText }}>
            {rest.map(({ swimmer, minutes }) => `${names.get(swimmer)} (${minutes < 1 ? "<1" : minutes} min)`).join(", ")}
          </Text>
        </Text>
      ) : null}

      {breaks.length > 0 && !started ? (
        <View>
          <GroupLabel>Suggested Breaks</GroupLabel>
          <Panel>
            {breaks.map(({ afterEventId, swimmers }, i) => {
              const event = state.events.find((e) => e.id === afterEventId)!
              return (
                <View key={afterEventId} style={[styles.breakRow, i > 0 && styles.divided]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>
                      {BREAK_MINUTES} min after Event {event.number}
                    </Text>
                    <Text style={styles.detail}>
                      {swimmers} swimmers under {SHORT_REST_MINUTES} min rest
                    </Text>
                  </View>
                  <SmallButton
                    label="Add"
                    disabled={pending}
                    onPress={() => void run({ type: "setBreak", eventId: afterEventId, minutes: (event.breakMinutes ?? 0) + BREAK_MINUTES })}
                  />
                </View>
              )
            })}
          </Panel>
        </View>
      ) : null}

      {shown.map(({ event, rows, heats }, index) => (
        <Fragment key={event.id}>
          <Panel>
            <EventTitle event={event} />
            {Array.from({ length: heats }, (_, i) => i + 1).map((heat) => (
              <View key={heat} style={styles.heat}>
                <Text style={styles.heatLabel}>
                  Heat {heat} of {heats}
                </Text>
                {state.settings.lanes.map((lane) => {
                  const row = rows.find((r) => r.heat === heat && r.lane === lane)
                  const on = picked?.eventId === event.id && picked.heat === heat && picked.lane === lane
                  return (
                    <Pressable
                      key={lane}
                      accessibilityRole="button"
                      accessibilityLabel={`Heat ${heat}, lane ${lane}${row ? `, ${row.entry.name}` : ", empty"}`}
                      accessibilityState={{ selected: on }}
                      disabled={event.posted || pending || (!row && picked?.eventId !== event.id)}
                      onPress={() => tap({ eventId: event.id, heat, lane }, Boolean(row))}
                      style={({ pressed }) => [styles.lane, on && styles.laneOn, pressed && !on && styles.pressed]}
                    >
                      <Text style={styles.laneNumber}>{lane}</Text>
                      {row ? (
                        <>
                          <View style={{ flex: 1 }}>
                            <View style={styles.nameRow}>
                              <Text numberOfLines={1} style={styles.name}>
                                {row.entry.name}
                              </Text>
                              {event.isRelay ? null : <TeamPillFor settings={state.settings} team={row.entry.team} />}
                            </View>
                            {row.entry.relay ? (
                              <Text style={styles.detail}>{row.entry.relay.legs.map((id) => names.get(id)).join(", ")}</Text>
                            ) : null}
                          </View>
                          <Text style={styles.seed}>{entryTime(row.entry)}</Text>
                        </>
                      ) : null}
                    </Pressable>
                  )
                })}
              </View>
            ))}
          </Panel>
          {event.breakMinutes && index < shown.length - 1 ? (
            <Panel style={styles.break}>
              <Text style={styles.breakText}>{event.breakMinutes} Min Break</Text>
              {started ? null : (
                <RowIcon
                  icon="x"
                  label="Remove Break"
                  disabled={pending}
                  onPress={() => void run({ type: "setBreak", eventId: event.id, minutes: null })}
                />
              )}
            </Panel>
          ) : null}
        </Fragment>
      ))}
    </View>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    sheets: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
    rest: { color: c.textSecondary, fontSize: 14, lineHeight: 20 },
    breakRow: { alignItems: "center", flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.sm, paddingVertical: 10 },
    divided: { borderTopColor: c.borderSecondary, borderTopWidth: StyleSheet.hairlineWidth },
    detail: { color: c.textSecondary, fontSize: 13, marginTop: 1 },
    heat: { borderTopColor: c.borderSecondary, borderTopWidth: StyleSheet.hairlineWidth, paddingBottom: 4 },
    heatLabel: { color: c.textTertiary, fontSize: 13, fontWeight: "600", paddingBottom: 2, paddingHorizontal: spacing.sm, paddingTop: 10 },
    lane: { alignItems: "center", flexDirection: "row", gap: spacing.sm, minHeight: 40, paddingHorizontal: spacing.sm, paddingVertical: 4 },
    laneOn: { backgroundColor: c.primaryBg },
    pressed: { backgroundColor: c.bgHover },
    laneNumber: { color: c.accent, fontSize: 15, fontVariant: ["tabular-nums"], fontWeight: "600", minWidth: 16, textAlign: "right" },
    nameRow: { alignItems: "center", flexDirection: "row", gap: 6 },
    name: { color: c.text, flexShrink: 1, fontSize: 15 },
    seed: { color: c.textSecondary, fontSize: 14, fontVariant: ["tabular-nums"] },
    break: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", minHeight: 44, paddingLeft: spacing.sm, paddingRight: 6 },
    breakText: { color: c.accent, fontSize: 15, fontWeight: "600" },
  })
}
