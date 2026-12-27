import { useMemo, useState } from "react"
import { Alert, Pressable, StyleSheet, Text, View } from "react-native"
import { intrasquadEventName, type IconName, type IntrasquadEventItem } from "@swimbuzz/shared"
import {
  BREAK_MINUTES,
  BREAK_REST_MINUTES,
  movedEventIds,
  programOf,
  type BreakSuggestion,
} from "@swimbuzz/shared/intrasquad"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { Button, usePalette } from "@swimbuzz/ui"
import { INTRASQUAD_SHEETS, type IntrasquadSheet } from "../../lib/intrasquad-pdf"
import { Icon } from "../Icon"
import { Panel } from "../Panel"
import { HeatLanes } from "./HeatLanes"
import { Empty, EventBadge, RowIcon, SmallButton, Working, type RunProps } from "./ui"
import { useDragOrder, type PageScroll } from "./use-drag-order"
import { useOrderOptimal } from "./use-order-optimal"

const SHEET_ICONS = { psych: "psych", heats: "heat", timers: "stopwatch", results: "trophy" } as const satisfies Record<IntrasquadSheet, IconName>

export function ProgramTab({
  state,
  run,
  pending,
  saving,
  goTo,
  openSheet,
  openingSheet,
  page,
}: RunProps & { openSheet: (kind: IntrasquadSheet) => void; openingSheet: IntrasquadSheet | null; page: PageScroll }) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const [ordering, setOrdering] = useState(false)
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const program = useMemo(() => programOf(state), [state])
  const optimal = useOrderOptimal(state)
  const move = (id: string, to: number) => void run({ type: "orderEvents", eventIds: movedEventIds(state, id, to) })
  const { drag, rowRef, handleProps } = useDragOrder(
    program.map(({ event }) => event.id),
    move,
    page
  )
  if (!program.some((e) => e.rows.length > 0)) {
    return <Empty action={{ label: "Go to Entries", onPress: () => goTo("entries") }}>No entries yet.</Empty>
  }

  async function makeOrder() {
    setOrdering(true)
    await run({ type: "makeOrder" })
    setOrdering(false)
  }

  const confirmOrder = (title: string, confirm: string) =>
    Alert.alert(title, undefined, [
      { text: "Cancel", style: "cancel" },
      { text: confirm, onPress: () => void makeOrder() },
    ])

  if (ordering) return <Working label="Making event order…" />
  if (!state.eventsOrdered) {
    return (
      <Button
        label="Make Event Order"
        disabled={pending}
        onPress={() =>
          state.settings.signupsOpen ? confirmOrder("Close sign-ups and make the event order?", "Make Order") : void makeOrder()
        }
      />
    )
  }
  const names = new Map(state.swimmers.map((s) => [s.athleteId, s.name]))
  const started = state.lanes.some((l) => l.watchMs.length > 0 || l.status)
  const final = state.heatSheetFinal
  const hasBreaks = program.some(({ event }) => event.breakMinutes)
  const sheets: IntrasquadSheet[] = state.settings.phoneTiming ? ["psych", "heats"] : ["psych", "heats", "timers"]
  const dragFrom = program.findIndex(({ event }) => event.id === drag?.id)

  function toggle(id: string) {
    const next = new Set(open)
    if (!next.delete(id)) next.add(id)
    setOpen(next)
  }

  const setBreak = (eventId: string, minutes: number | null) => void run({ type: "setBreak", eventId, minutes })

  /** What's between an event and the next: a break, one suggested, or just a line. */
  function between(event: IntrasquadEventItem, suggestion: BreakSuggestion | null) {
    if (event.breakMinutes) {
      return (
        <View style={[styles.break, styles.taken]}>
          <Text style={[styles.breakText, styles.fill]}>{event.breakMinutes} Min Break</Text>
          {started ? null : <RowIcon icon="x" label="Remove Break" disabled={pending} onPress={() => setBreak(event.id, null)} />}
        </View>
      )
    }
    if (started) return <View style={styles.divider} />
    if (suggestion) {
      const { swimmers } = suggestion
      return (
        <View style={[styles.break, styles.suggested]}>
          <View style={styles.fill}>
            <Text style={styles.breakText}>Suggested {BREAK_MINUTES} Min Break</Text>
            <Text style={styles.detail}>
              {swimmers} {swimmers === 1 ? "swimmer" : "swimmers"} under {BREAK_REST_MINUTES} min rest
            </Text>
          </View>
          <SmallButton label="Reject" disabled={pending} onPress={() => setBreak(event.id, 0)} />
          <SmallButton label="Accept" primary disabled={pending} onPress={() => setBreak(event.id, BREAK_MINUTES)} />
        </View>
      )
    }
    return <View style={styles.divider} />
  }

  /** On the line over an event, drawn with the event so it's on top of both. */
  function addBreak(before: IntrasquadEventItem, suggestion: BreakSuggestion | null) {
    if (before.breakMinutes || suggestion || started) return null
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Add Break after Event ${before.number}`}
        accessibilityState={{ disabled: pending }}
        disabled={pending}
        hitSlop={8}
        onPress={() => setBreak(before.id, BREAK_MINUTES)}
        style={({ pressed }) => [styles.plus, pressed && styles.pressed, pending && styles.disabled]}
      >
        <Icon name="plus" size={12} color={c.textTertiary} />
      </Pressable>
    )
  }

  return (
    <View style={{ gap: spacing.md }}>
      <View style={styles.sheets}>
        {sheets.map((kind) => (
          <SmallButton
            key={kind}
            label={INTRASQUAD_SHEETS[kind]}
            icon={SHEET_ICONS[kind]}
            busy={openingSheet === kind}
            // The sheet comes from what's saved.
            disabled={saving || openingSheet != null}
            onPress={() => openSheet(kind)}
          />
        ))}
        <View style={styles.actions}>
          {final ? null : (
            <SmallButton
              label="Optimize"
              icon="play"
              disabled={pending || optimal !== false}
              onPress={() =>
                confirmOrder(hasBreaks ? "Optimize the event order and clear breaks?" : "Optimize the event order?", "Optimize")
              }
            />
          )}
          {final && !started ? (
            <SmallButton label="Reopen" icon="unlock" disabled={pending} onPress={() => void run({ type: "finalizeHeats", final: false })} />
          ) : null}
          {final ? null : (
            <SmallButton
              label="Finalize"
              icon="lock"
              primary
              disabled={pending}
              onPress={() =>
                Alert.alert("Finalize and post the meet program?", undefined, [
                  { text: "Cancel", style: "cancel" },
                  { text: "Finalize", onPress: () => void run({ type: "finalizeHeats", final: true }) },
                ])
              }
            />
          )}
        </View>
      </View>

      <Panel>
        {program.map((item, index) => {
          const { event, heats, suggestion } = item
          const name = intrasquadEventName(event)
          const expanded = heats > 0 && open.has(event.id)
          const landing = drag != null && drag.to === index && dragFrom !== index
          return (
            <View key={event.id}>
              <View style={drag?.id === event.id && styles.disabled}>
                <View ref={rowRef(event.id)} collapsable={false} style={styles.row}>
                  {final ? null : (
                    <View
                      accessible
                      accessibilityRole="adjustable"
                      accessibilityLabel={`Move Event ${event.number}, ${name}`}
                      accessibilityActions={[
                        { name: "increment", label: "Move Up" },
                        { name: "decrement", label: "Move Down" },
                      ]}
                      onAccessibilityAction={({ nativeEvent }) => {
                        const to = index + (nativeEvent.actionName === "increment" ? -1 : 1)
                        if (!pending && to >= 0 && to < program.length) move(event.id, to)
                      }}
                      pointerEvents={pending ? "none" : "auto"}
                      style={styles.handle}
                      {...handleProps(event.id)}
                    >
                      <Icon name="grip" size={18} color={c.textTertiary} />
                    </View>
                  )}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded, disabled: heats === 0 }}
                    disabled={heats === 0}
                    onPress={() => toggle(event.id)}
                    style={({ pressed }) => [styles.event, final && styles.eventFinal, pressed && styles.pressed]}
                  >
                    <EventBadge number={event.number} />
                    <View style={styles.fill}>
                      <Text numberOfLines={1} style={styles.name}>
                        {name}
                      </Text>
                      <Text style={styles.detail}>{heats === 0 ? "No relays yet" : `${heats} ${heats === 1 ? "heat" : "heats"}`}</Text>
                    </View>
                    {heats === 0 ? null : (
                      <View style={expanded && styles.flipped}>
                        <Icon name="chevronDown" size={16} color={c.textTertiary} />
                      </View>
                    )}
                  </Pressable>
                </View>
                {expanded ? <HeatLanes item={item} names={names} state={state} run={run} pending={pending} /> : null}
                {landing ? <View pointerEvents="none" style={[styles.landing, dragFrom > index ? { top: 0 } : { bottom: 0 }]} /> : null}
              </View>
              {index < program.length - 1 ? between(event, suggestion) : null}
              {index > 0 ? addBreak(program[index - 1]!.event, program[index - 1]!.suggestion) : null}
            </View>
          )
        })}
      </Panel>
    </View>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    actions: { flexDirection: "row", gap: spacing.xs, marginLeft: "auto" },
    sheets: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
    fill: { flex: 1 },
    row: { alignItems: "stretch", flexDirection: "row", minHeight: 54 },
    handle: { alignItems: "center", justifyContent: "center", width: 38 },
    event: { alignItems: "center", flex: 1, flexDirection: "row", gap: spacing.xs, paddingRight: spacing.sm, paddingVertical: 6 },
    eventFinal: { paddingLeft: spacing.sm },
    name: { color: c.text, fontSize: 15, fontWeight: "500" },
    detail: { color: c.textSecondary, fontSize: 13, marginTop: 1 },
    flipped: { transform: [{ rotate: "180deg" }] },
    landing: { backgroundColor: c.primary, height: 2, left: 0, position: "absolute", right: 0 },
    divider: { backgroundColor: c.borderSecondary, height: StyleSheet.hairlineWidth },
    plus: {
      alignItems: "center",
      alignSelf: "center",
      backgroundColor: c.bgContainer,
      borderColor: c.border,
      borderRadius: 10,
      borderWidth: 1,
      height: 20,
      justifyContent: "center",
      position: "absolute",
      top: -10,
      width: 20,
    },
    break: {
      alignItems: "center",
      borderColor: c.borderSecondary,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderTopWidth: StyleSheet.hairlineWidth,
      flexDirection: "row",
      gap: spacing.xs,
      minHeight: 44,
      paddingLeft: spacing.sm,
      paddingRight: 6,
      paddingVertical: 6,
    },
    taken: { backgroundColor: c.bgHover, paddingVertical: 0 },
    suggested: { backgroundColor: c.primaryBg },
    breakText: { color: c.accent, fontSize: 15, fontWeight: "600" },
    pressed: { backgroundColor: c.bgHover },
    disabled: { opacity: 0.45 },
  })
}
