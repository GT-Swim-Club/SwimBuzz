import type { TextInputInstance } from "react-native"
import { useMemo, useRef, useState, type ReactNode } from "react"
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native"
import { formatTime, intrasquadEventName, parseTypedTime, type IntrasquadEventItem } from "@swimbuzz/shared"
import {
  eventLanes,
  heatCount,
  officialTime,
  postedTotals,
  splitDistances,
  splitIntervals,
  watchesDisagree,
  type LaneRow,
} from "@swimbuzz/shared/intrasquad"
import { radii, spacing, type ColorPalette } from "@swimbuzz/tokens"
import { Button, usePalette } from "@swimbuzz/ui"
import { useThemePreference } from "../../lib/theme"
import { FormGroup, FormRow } from "../FormRows"
import { EmptyPanel, Panel } from "../Panel"
import { ButtonRow, Empty, EventTitle, RowIcon, Score, TeamPillFor, type RunProps } from "./ui"

const isIn = (row: LaneRow) => row.timeMs != null || row.status != null
/** Watches too far apart: the event won't post itself until someone looks. */
const needsLook = (row: LaneRow) => !row.status && !row.staffSet && watchesDisagree(row.watchMs)

/** Ask before typed times that aren't saved are lost. */
export function confirmLeave(dirty: boolean, leave: () => void) {
  if (!dirty) return leave()
  Alert.alert("Leave without saving this heat?", undefined, [
    { text: "Cancel", style: "cancel" },
    { text: "Leave", style: "destructive", onPress: leave },
  ])
}

export function ResultsTab(props: RunProps & { dirty: boolean; setDirty: (dirty: boolean) => void }) {
  const { state, run, pending, goTo, dirty, setDirty } = props
  const c = usePalette()
  const events = useMemo(
    () =>
      state.events
        .map((event) => {
          const rows = eventLanes(state, event)
          return { event, rows, heats: heatCount(state, event, rows) }
        })
        .filter((e) => e.rows.length > 0),
    [state]
  )
  // Pick up at the first heat still missing a time.
  const [at, setAt] = useState(() => {
    for (const [index, { rows }] of events.entries()) {
      const open = rows.find((r) => !isIn(r))
      if (open) return { index, heat: open.heat }
    }
    return { index: 0, heat: 1 }
  })

  if (!state.heatSheetFinal) {
    return <Empty action={{ label: "Go to Heats", onPress: () => goTo("heats") }}>Finalize the heat sheet first.</Empty>
  }
  const current = events[at.index]
  if (!current) return <EmptyPanel>No entries.</EmptyPanel>
  const { event, rows, heats } = current

  function go(next: { index: number; heat: number }) {
    confirmLeave(dirty, () => {
      setDirty(false)
      setAt(next)
    })
  }
  const previous =
    at.heat > 1 ? { ...at, heat: at.heat - 1 } : at.index > 0 ? { index: at.index - 1, heat: events[at.index - 1]!.heats } : null
  const next = at.heat < heats ? { ...at, heat: at.heat + 1 } : at.index < events.length - 1 ? { index: at.index + 1, heat: 1 } : null
  const ready = !dirty && rows.every(isIn)

  /** How far along an event is, under its name in the list. */
  const progress = (e: (typeof events)[number]) => {
    if (e.event.posted) return "Posted"
    const entered = e.rows.filter(isIn).length
    if (e.rows.some(needsLook)) return "Check times"
    return entered > 0 ? `${entered}/${e.rows.length}` : undefined
  }

  return (
    <View style={{ gap: spacing.md }}>
      <Score settings={state.settings} score={postedTotals(state).combined} />
      <FormGroup flush>
        <FormRow
          first
          icon="eventOrder"
          label="Event"
          value={`${event.number}. ${intrasquadEventName(event)}`}
          menu={[
            {
              items: events.map((e, index) => ({
                label: `${e.event.number}. ${intrasquadEventName(e.event)}`,
                hint: progress(e),
                selected: index === at.index,
                onPress: () => index !== at.index && go({ index, heat: e.rows.find((r) => !isIn(r))?.heat ?? 1 }),
              })),
            },
          ]}
        />
      </FormGroup>
      <Panel>
        <EventTitle event={event}>
          <RowIcon icon="chevronLeft" label="Previous Heat" disabled={!previous || pending} onPress={() => previous && go(previous)} />
          <Text style={{ color: c.textSecondary, fontSize: 14, fontVariant: ["tabular-nums"] }}>
            Heat {at.heat} of {heats}
          </Text>
          <RowIcon icon="chevronRight" label="Next Heat" disabled={!next || pending} onPress={() => next && go(next)} />
        </EventTitle>
        <HeatForm
          key={`${event.id}-${at.heat}`}
          {...props}
          event={event}
          heat={at.heat}
          rows={rows.filter((r) => r.heat === at.heat)}
          onSaved={() => {
            setDirty(false)
            // On to the next heat, but stop at an event's end to post it.
            if (at.heat < heats) setAt({ ...at, heat: at.heat + 1 })
          }}
          // One gold button at a time: post once every time is in, save until then.
          saveVariant={ready ? "secondary" : "primary"}
        >
          {event.posted ? (
            <Button
              label="Unpost"
              variant="secondary"
              disabled={pending}
              onPress={() => void run({ type: "postEvent", eventId: event.id, posted: false })}
              style={{ flex: 1 }}
            />
          ) : (
            <Button
              label={`Post Event ${event.number}`}
              variant={ready ? "primary" : "secondary"}
              disabled={pending || !ready}
              onPress={async () => {
                if ((await run({ type: "postEvent", eventId: event.id, posted: true })) && at.index < events.length - 1) {
                  setAt({ index: at.index + 1, heat: 1 })
                }
              }}
              style={{ flex: 1, paddingHorizontal: spacing.xs }}
            />
          )}
        </HeatForm>
      </Panel>
    </View>
  )
}

type LaneDraft = { watches: string[]; splits: string[]; status: "" | "NS" | "DQ" }

function laneDraft(row: LaneRow, watches: number, marks: number): LaneDraft {
  const text = (ms: number | undefined) => (ms != null ? formatTime(ms) : "")
  return {
    watches: Array.from({ length: Math.max(watches, row.watchMs.length) }, (_, i) => text(row.watchMs[i])),
    splits: Array.from({ length: marks }, (_, i) => text(row.splitMs[i])),
    status: row.status ?? "",
  }
}

function HeatForm({
  state,
  run,
  pending,
  event,
  heat,
  rows,
  setDirty,
  onSaved,
  saveVariant,
  children,
}: RunProps & {
  event: IntrasquadEventItem
  heat: number
  rows: LaneRow[]
  setDirty: (dirty: boolean) => void
  onSaved: () => void
  saveVariant: "primary" | "secondary"
  /** Another button beside Save Heat. */
  children: ReactNode
}) {
  const c = usePalette()
  const { colorScheme } = useThemePreference()
  const styles = useMemo(() => makeStyles(c), [c])
  const marks = state.settings.splits ? splitDistances(event.event, event.isRelay) : []
  // Only the lanes changed here: the others fill in as their timers type.
  const [changed, setChanged] = useState<Record<number, LaneDraft>>({})
  const drafts = rows.map((row) => changed[row.lane] ?? laneDraft(row, state.settings.watches, marks.length))
  /** Every box by its place in the heat, so the keyboard's Next goes to the one after. */
  const boxes = useRef(new Map<number, TextInputInstance>())

  function update(index: number, change: (draft: LaneDraft) => LaneDraft) {
    const { lane } = rows[index]!
    const shown = drafts[index]!
    setChanged((prev) => ({ ...prev, [lane]: change(prev[lane] ?? shown) }))
    setDirty(true)
  }

  async function save() {
    const lanes = []
    for (const [i, draft] of drafts.entries()) {
      const { lane } = rows[i]!
      if (!(lane in changed)) continue
      const read = (texts: string[]) => texts.filter((t) => t.trim()).map(parseTypedTime)
      const watchMs = draft.status === "NS" ? [] : read(draft.watches)
      const splitMs = draft.status === "NS" ? [] : read(draft.splits)
      if (watchMs.includes(null) || splitMs.includes(null)) return Alert.alert(`Check lane ${lane}'s times`)
      const finish = officialTime(watchMs as number[])
      if (splitMs.length > 0 && (finish == null || !splitIntervals(splitMs as number[], finish, marks.length))) {
        return Alert.alert(`Check lane ${lane}'s splits`)
      }
      lanes.push({ lane, watchMs: watchMs as number[], splitMs: splitMs as number[], status: draft.status || null })
    }
    if (lanes.length > 0) {
      if (!(await run({ type: "saveTimes", eventId: event.id, heat, lanes }))) return
      setChanged({})
    }
    onSaved()
  }

  let box = 0
  return (
    <View>
      {rows.length === 0 ? <Text style={styles.none}>Empty heat</Text> : null}
      {rows.map((row, i) => {
        const draft = drafts[i]!
        const watchMs = draft.watches.map(parseTypedTime).filter((ms): ms is number => ms != null)
        const official = officialTime(watchMs)
        const input = (kind: "watches" | "splits", index: number, label: string, placeholder: string) => {
          const text = draft[kind][index]!
          const place = box++
          const ms = parseTypedTime(text)
          return (
            <TextInput
              key={`${kind}${index}`}
              ref={(element) => {
                if (element) boxes.current.set(place, element)
                else boxes.current.delete(place)
              }}
              accessibilityLabel={`Lane ${row.lane} ${label}`}
              placeholder={placeholder}
              placeholderTextColor={c.textQuaternary}
              keyboardAppearance={colorScheme}
              keyboardType="numbers-and-punctuation"
              returnKeyType="next"
              submitBehavior="submit"
              selectTextOnFocus
              editable={draft.status !== "NS"}
              value={text}
              onChangeText={(value) => update(i, (d) => ({ ...d, [kind]: d[kind].map((t, x) => (x === index ? value : t)) }))}
              onSubmitEditing={() => {
                const after = boxes.current.get(place + 1)
                if (after) after.focus()
                else boxes.current.get(place)?.blur()
              }}
              onBlur={() => {
                // "2834" reads back as 28.34 once you leave the box.
                if (ms != null && formatTime(ms) !== text) {
                  update(i, (d) => ({ ...d, [kind]: d[kind].map((t, x) => (x === index ? formatTime(ms) : t)) }))
                }
              }}
              style={[styles.box, text.trim() !== "" && ms == null && styles.boxBad, draft.status === "NS" && styles.off]}
            />
          )
        }
        return (
          <View key={row.lane} style={styles.lane}>
            <View style={styles.laneHead}>
              <Text style={styles.laneNumber}>{row.lane}</Text>
              <Text numberOfLines={1} style={styles.name}>
                {row.entry.name}
              </Text>
              {event.isRelay ? null : <TeamPillFor settings={state.settings} team={row.entry.team} />}
              <Text style={[styles.official, watchesDisagree(watchMs) && { color: c.warningText }]}>
                {draft.status || (official != null ? formatTime(official) : "")}
              </Text>
            </View>
            <View style={styles.boxes}>
              {marks.map((mark, m) => input("splits", m, `split at ${mark}`, String(mark)))}
              {draft.watches.map((_, w) => input("watches", w, `watch ${w + 1}`, draft.watches.length > 1 ? `Watch ${w + 1}` : "Time"))}
              <View style={styles.statuses}>
                {(["NS", "DQ"] as const).map((status) => {
                  const on = draft.status === status
                  return (
                    <Pressable
                      key={status}
                      accessibilityRole="button"
                      accessibilityLabel={`Lane ${row.lane} ${status === "NS" ? "no show" : "disqualified"}`}
                      accessibilityState={{ selected: on }}
                      onPress={() => update(i, (d) => ({ ...d, status: on ? "" : status }))}
                      style={({ pressed }) => [styles.status, on && styles.statusOn, pressed && !on && styles.pressed]}
                    >
                      <Text style={[styles.statusText, on && { color: c.error }]}>{status}</Text>
                    </Pressable>
                  )
                })}
              </View>
            </View>
          </View>
        )
      })}
      <ButtonRow style={styles.actions}>
        <Button label="Save Heat" variant={saveVariant} disabled={pending} onPress={() => void save()} style={{ flex: 1, paddingHorizontal: spacing.xs }} />
        {children}
      </ButtonRow>
    </View>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    none: { color: c.textSecondary, fontSize: 14, paddingVertical: spacing.lg, textAlign: "center" },
    lane: { borderTopColor: c.borderSecondary, borderTopWidth: StyleSheet.hairlineWidth, gap: 8, padding: spacing.sm },
    laneHead: { alignItems: "center", flexDirection: "row", gap: 8 },
    laneNumber: { color: c.accent, fontSize: 16, fontVariant: ["tabular-nums"], fontWeight: "700" },
    name: { color: c.text, flexShrink: 1, fontSize: 16, fontWeight: "600" },
    official: { color: c.text, flex: 1, fontSize: 16, fontVariant: ["tabular-nums"], fontWeight: "700", minWidth: 60, textAlign: "right" },
    boxes: { alignItems: "center", flexDirection: "row", flexWrap: "wrap", gap: 6 },
    box: {
      borderColor: c.border,
      borderRadius: radii.md,
      borderWidth: 1,
      color: c.text,
      fontSize: 16,
      fontVariant: ["tabular-nums"],
      height: 42,
      paddingHorizontal: 8,
      textAlign: "right",
      width: 88,
    },
    boxBad: { borderColor: c.error },
    off: { opacity: 0.4 },
    statuses: { flexDirection: "row", marginLeft: "auto" },
    status: { alignItems: "center", borderRadius: radii.md, height: 40, justifyContent: "center", width: 40 },
    statusOn: { backgroundColor: c.errorBg },
    pressed: { backgroundColor: c.bgHover },
    statusText: { color: c.textTertiary, fontSize: 14, fontWeight: "700" },
    actions: { borderTopColor: c.borderSecondary, borderTopWidth: StyleSheet.hairlineWidth, padding: spacing.sm },
  })
}
