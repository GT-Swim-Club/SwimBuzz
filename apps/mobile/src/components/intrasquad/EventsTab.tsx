import { useMemo } from "react"
import { Alert, Pressable, StyleSheet, Text, View } from "react-native"
import {
  entriesDropped,
  EVENT_COLUMNS,
  eventNames,
  removeEventsQuestion,
  toggleEvents,
  type EventChange,
} from "@swimbuzz/shared/intrasquad"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { usePalette } from "@swimbuzz/ui"
import { GroupLabel, Panel } from "../Panel"
import { Check, SmallButton, type RunProps } from "./ui"

export function EventsTab({ state, run }: RunProps) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const locked = state.heatSheetFinal
  const names = eventNames(state)

  function change(next: EventChange) {
    const command = { type: "setEvents", ...next } as const
    if (entriesDropped(state, next) === 0) return void run(command)
    Alert.alert(removeEventsQuestion(state, next), undefined, [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => void run(command) },
    ])
  }

  const picker = (label: string, events: string[]) => (
    <View>
      <GroupLabel>{label}</GroupLabel>
      {locked ? null : (
        <View style={styles.fills}>
          {EVENT_COLUMNS.map((column) => {
            const next = toggleEvents(state, events, column.genders)
            const label = `${next.add.length > 0 ? "All" : "Clear"} ${column.label}`
            return <SmallButton key={column.label} label={label} onPress={() => change(next)} />
          })}
        </View>
      )}
      <Panel>
        <View style={styles.row} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Text style={[styles.head, styles.name]}>Event</Text>
          {EVENT_COLUMNS.map((column) => (
            <Text key={column.label} style={[styles.head, styles.headCell]}>
              {column.label}
            </Text>
          ))}
        </View>
        {events.map((event) => (
          <View key={event} style={[styles.row, styles.divided]}>
            <Text numberOfLines={1} style={[styles.event, styles.name]}>
              {event}
            </Text>
            {EVENT_COLUMNS.map(({ label: column, genders }) => {
              const offered = state.events.filter((e) => e.event === event && genders.some((g) => g === e.gender))
              const on = offered.length === genders.length
              const partial = offered.length > 0 && !on
              return (
                <Pressable
                  key={column}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: partial ? "mixed" : on, disabled: locked }}
                  accessibilityLabel={`${column} ${event}`}
                  disabled={locked}
                  onPress={() => change(toggleEvents(state, [event], genders))}
                  style={({ pressed }) => [styles.cell, pressed && styles.pressed]}
                >
                  <Check on={on} partial={partial} disabled={locked} />
                </Pressable>
              )
            })}
          </View>
        ))}
      </Panel>
    </View>
  )

  return (
    <View style={{ gap: spacing.md }}>
      {picker("Individual", names.individual)}
      {picker("Relays", names.relay)}
    </View>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    fills: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs, marginBottom: spacing.xs },
    row: { alignItems: "center", flexDirection: "row", paddingLeft: spacing.sm },
    divided: { borderTopColor: c.borderSecondary, borderTopWidth: StyleSheet.hairlineWidth },
    name: { flex: 1 },
    head: { color: c.textTertiary, fontSize: 12, fontWeight: "600", paddingVertical: 7 },
    headCell: { textAlign: "center", width: 88 },
    event: { color: c.text, fontSize: 15, fontWeight: "500" },
    cell: { alignItems: "center", height: 46, justifyContent: "center", width: 88 },
    pressed: { backgroundColor: c.bgHover },
  })
}
