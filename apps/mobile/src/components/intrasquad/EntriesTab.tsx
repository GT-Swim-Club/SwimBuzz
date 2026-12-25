import { useMemo, useState } from "react"
import { Alert, Pressable, StyleSheet, Text, View } from "react-native"
import {
  formatTime,
  formatZonedInstant,
  parseTypedTime,
  utcToZonedParts,
  zonedTimeToUtc,
  type IntrasquadCommand,
  type IntrasquadEventItem,
  type IntrasquadSwimmerItem,
} from "@swimbuzz/shared"
import { entrySeed, seedCheck } from "@swimbuzz/shared/intrasquad"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { BottomSheet, Button, SheetPresence, TextField, usePalette } from "@swimbuzz/ui"
import { DateSelector, TimeSelector } from "../DateTimeSelector"
import { FormGroup, FormInputRow, FormRow } from "../FormRows"
import { EmptyPanel, Panel, PanelRow } from "../Panel"
import { SearchField } from "../SearchField"
import { ButtonRow, Check, Empty, TeamPillFor, type RunProps } from "./ui"

const CHECK_LABELS = { fast: "Faster than best", slow: "Slower than best", none: "No time on record" } as const

type Sheet = { kind: "add" } | { kind: "settings" } | { kind: "swimmer"; athleteId: string }

export function EntriesTab(props: RunProps) {
  const { state, run, pending, goTo } = props
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [query, setQuery] = useState("")
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = state.swimmers.filter((s) => words.every((w) => s.name.toLowerCase().includes(w)))
  const { signupsOpen, signupClosesAt: closes } = state.settings
  const order = new Map(state.events.map((e, i) => [e.id, { event: e, i }]))
  const noEvents = state.events.length === 0

  function toggleSignups() {
    const command = { type: "settings", signupsOpen: !signupsOpen } as const
    if (!state.eventsOrdered || signupsOpen) return void run(command)
    // Opening them again drops the event order.
    Alert.alert("Open sign-ups and clear the event order?", undefined, [
      { text: "Cancel", style: "cancel" },
      { text: "Open Sign-Ups", onPress: () => void run(command) },
    ])
  }

  return (
    <View style={{ gap: spacing.sm }}>
      {state.heatSheetFinal ? null : (
        <ButtonRow>
          <Button
            label={signupsOpen ? "Close Sign-Ups" : "Open Sign-Ups"}
            variant={signupsOpen ? "secondary" : "primary"}
            disabled={pending || noEvents}
            onPress={toggleSignups}
            style={styles.button}
          />
          <Button label="Settings" accessibilityLabel="Sign-Up Settings" variant="secondary" onPress={() => setSheet({ kind: "settings" })} style={styles.button} />
        </ButtonRow>
      )}
      <Button label="Add Swimmer" variant="secondary" disabled={noEvents} onPress={() => setSheet({ kind: "add" })} />
      {signupsOpen && closes ? <Text style={styles.closes}>Closes {formatZonedInstant(closes, state.timeZone).date}</Text> : null}

      {state.swimmers.length === 0 ? (
        <Empty action={noEvents ? { label: "Add Events", onPress: () => goTo("events") } : undefined}>
          {noEvents ? "No events yet." : "No sign-ups yet."}
        </Empty>
      ) : (
        <>
          <View style={{ flexDirection: "row" }}>
            <SearchField
              value={query}
              onChange={setQuery}
              placeholder={`Search ${state.swimmers.length} ${state.swimmers.length === 1 ? "swimmer" : "swimmers"}…`}
            />
          </View>
          {shown.length === 0 ? (
            <EmptyPanel>No matching swimmers.</EmptyPanel>
          ) : (
            <Panel>
              {shown.map((s, index) => (
                <Pressable
                  key={s.athleteId}
                  accessibilityRole="button"
                  onPress={() => setSheet({ kind: "swimmer", athleteId: s.athleteId })}
                  style={({ pressed }) => [styles.swimmer, index > 0 && styles.divided, pressed && styles.pressed]}
                >
                  <View style={styles.nameRow}>
                    <Text numberOfLines={1} style={[styles.name, s.scratched && styles.scratched]}>
                      {s.name}
                    </Text>
                    <TeamPillFor settings={state.settings} team={s.team} />
                  </View>
                  <View style={styles.entries}>
                    {s.entries
                      .flatMap((entry) => {
                        const found = order.get(entry.eventId)
                        return found ? [{ entry, ...found }] : []
                      })
                      .sort((a, b) => a.i - b.i)
                      .map(({ entry, event }) => {
                        const seedMs = entry.coachSeedMs ?? entry.seedMs
                        const check = seedMs != null ? seedCheck(seedMs, state.bests[s.athleteId]?.[event.event]) : null
                        return (
                          <Text key={entry.eventId} style={[styles.entry, entry.scratched && styles.scratched]}>
                            {event.event}
                            {seedMs != null ? (
                              <Text style={{ color: entry.scratched ? c.textTertiary : check ? c.warningText : c.text }}>
                                {`  ${formatTime(seedMs)}`}
                              </Text>
                            ) : null}
                          </Text>
                        )
                      })}
                  </View>
                </Pressable>
              ))}
            </Panel>
          )}
        </>
      )}

      <SheetPresence open={sheet != null}>
        {sheet?.kind === "add" ? (
          <AddSwimmerSheet
            {...props}
            onClose={() => setSheet(null)}
            onPick={(athleteId) => {
              setSheet(null)
              // One sheet at a time: open theirs once the list has slid away.
              setTimeout(() => setSheet({ kind: "swimmer", athleteId }), 450)
            }}
          />
        ) : sheet?.kind === "settings" ? (
          <SignupSettingsSheet {...props} onClose={() => setSheet(null)} />
        ) : sheet?.kind === "swimmer" ? (
          <SwimmerSheet key={sheet.athleteId} {...props} athleteId={sheet.athleteId} onClose={() => setSheet(null)} />
        ) : null}
      </SheetPresence>
    </View>
  )
}

function AddSwimmerSheet({ state, onPick, onClose }: RunProps & { onPick: (athleteId: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState("")
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const available = state.roster.filter(
    (a) => !state.swimmers.some((s) => s.athleteId === a.athleteId) && words.every((w) => a.name.toLowerCase().includes(w))
  )
  return (
    <BottomSheet visible scroll onClose={onClose} title="Add Swimmer">
      <View style={{ flexDirection: "row", marginBottom: spacing.sm }}>
        <SearchField value={query} onChange={setQuery} placeholder="Search swimmers…" />
      </View>
      {available.length > 0 ? (
        <Panel>
          {available.map((a, i) => (
            <PanelRow key={a.athleteId} first={i === 0} title={a.name} chevron={false} onPress={() => onPick(a.athleteId)} />
          ))}
        </Panel>
      ) : (
        <EmptyPanel>No matching swimmers.</EmptyPanel>
      )}
    </BottomSheet>
  )
}

/** A swimmer's events and times, as a coach edits them. */
function SwimmerSheet({ state, run, pending, athleteId, onClose }: RunProps & { athleteId: string; onClose: () => void }) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const swimmer: IntrasquadSwimmerItem | undefined = state.swimmers.find((s) => s.athleteId === athleteId)
  const athlete = state.roster.find((a) => a.athleteId === athleteId)
  const name = swimmer?.name ?? athlete?.name ?? ""
  const gender = swimmer?.gender ?? athlete?.gender
  const final = state.heatSheetFinal
  // What they're already in comes first, as it was when this opened.
  const [entered] = useState(() => new Set(swimmer?.entries.map((e) => e.eventId)))
  const events = state.events
    .filter((e) => e.gender === "X" || e.gender === gender)
    .sort((a, b) => Number(entered.has(b.id)) - Number(entered.has(a.id)))
  const [picked, setPicked] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (swimmer?.entries ?? []).map((e) => {
        const seed = entrySeed(swimmer!, e.eventId)
        return [e.eventId, seed != null ? formatTime(seed) : ""]
      })
    )
  )
  const bests = state.bests[athleteId] ?? {}

  async function act(command: IntrasquadCommand) {
    if (await run(command)) onClose()
  }

  function save() {
    const entries: { eventId: string; seedMs: number | null }[] = []
    for (const event of events) {
      if (!(event.id in picked)) continue
      const seedMs = event.isRelay ? null : parseTypedTime(picked[event.id]!)
      if (!event.isRelay && seedMs == null) return Alert.alert(`Enter a time for ${event.event}`)
      entries.push({ eventId: event.id, seedMs })
    }
    void act({ type: "saveSwimmer", athleteId, entries })
  }

  function toggle(eventId: string) {
    setPicked((prev) => {
      const { [eventId]: had, ...rest } = prev
      return had !== undefined ? rest : { ...prev, [eventId]: "" }
    })
  }

  const row = (event: IntrasquadEventItem, index: number) => {
    const on = event.id in picked
    const entry = swimmer?.entries.find((e) => e.eventId === event.id)
    const best = bests[event.event]
    const fixed = final && Boolean(entry)
    const seedMs = on && !event.isRelay ? parseTypedTime(picked[event.id]!) : null
    const check = seedMs != null ? seedCheck(seedMs, best) : null
    return (
      <PanelRow
        key={event.id}
        first={index === 0}
        title={event.event}
        subtitle={check ? (best ? `${CHECK_LABELS[check]} (${formatTime(best)})` : CHECK_LABELS[check]) : undefined}
        chevron={false}
        accessibilityLabel={`${event.event}, ${on ? "selected" : "not selected"}`}
        onPress={fixed ? undefined : () => toggle(event.id)}
        left={<Check on={on} disabled={fixed} />}
        right={
          on ? (
            <View style={styles.time}>
              {entry && (final || entry.scratched) ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={pending}
                  hitSlop={8}
                  onPress={() => void run({ type: "scratch", athleteId, eventId: event.id, scratched: !entry.scratched })}
                >
                  <Text style={styles.link}>{entry.scratched ? "Restore" : "Scratch"}</Text>
                </Pressable>
              ) : null}
              {!event.isRelay && best && picked[event.id] !== formatTime(best) ? (
                <Pressable
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => setPicked((prev) => ({ ...prev, [event.id]: formatTime(best) }))}
                >
                  <Text style={styles.usePb}>Use PB</Text>
                </Pressable>
              ) : null}
              {event.isRelay ? null : (
                <View style={styles.inputWrap}><TextField
                  accessibilityLabel={`${event.event} time`}
                  placeholder="Time"
                  keyboardType="numbers-and-punctuation"
                  value={picked[event.id]}
                  onChangeText={(value) => setPicked((prev) => ({ ...prev, [event.id]: value }))}
                  style={styles.input}
                /></View>
              )}
            </View>
          ) : null
        }
      />
    )
  }

  return (
    <BottomSheet visible scroll dismissible={!pending} onClose={onClose} title={name}>
      <View style={{ gap: spacing.sm }}>
        <Panel>{events.map(row)}</Panel>
        <Button label="Save" loading={pending} disabled={!swimmer && Object.keys(picked).length === 0} onPress={save} />
        {swimmer ? (
          <Button
            label={swimmer.scratched ? "Restore to Meet" : "Scratch from Meet"}
            variant="secondary"
            disabled={pending}
            onPress={() => void act({ type: "scratch", athleteId, scratched: !swimmer.scratched })}
          />
        ) : null}
        {swimmer && !final ? (
          <Button
            label="Remove"
            variant="danger"
            disabled={pending}
            onPress={() =>
              Alert.alert("Remove from the meet?", undefined, [
                { text: "Cancel", style: "cancel" },
                { text: "Remove", style: "destructive", onPress: () => void act({ type: "removeSwimmer", athleteId }) },
              ])
            }
          />
        ) : null}
      </View>
    </BottomSheet>
  )
}

function SignupSettingsSheet({ state, run, pending, onClose }: RunProps & { onClose: () => void }) {
  const { signupClosesAt, maxEvents, maxRelays } = state.settings
  const [initial] = useState(() => (signupClosesAt ? utcToZonedParts(new Date(signupClosesAt), state.timeZone) : null))
  const pad = (n: number) => String(n).padStart(2, "0")
  const [date, setDate] = useState(initial?.dateStr ?? "")
  const [time, setTime] = useState(initial ? `${pad(initial.hour)}:${pad(initial.minute)}` : "23:59")
  const [events, setEvents] = useState(maxEvents?.toString() ?? "")
  const [relays, setRelays] = useState(maxRelays?.toString() ?? "")
  const limit = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text) : null)
  const digits = (text: string) => text.replace(/\D/g, "").slice(0, 2)

  async function save() {
    const saved = await run({
      type: "settings",
      signupClosesAt: date ? zonedTimeToUtc(date, time || "23:59", state.timeZone).toISOString() : null,
      maxEvents: limit(events),
      maxRelays: limit(relays),
    })
    if (saved) onClose()
  }

  return (
    <BottomSheet visible onClose={onClose} title="Sign-Up Settings">
      <FormGroup>
        <DateSelector
          value={date}
          onChange={setDate}
          optional
          placeholder="Never"
          renderTrigger={(open, display, control) => (
            <FormRow first icon="calendar" label="Closes" value={display} placeholder="Never" onPress={open}>
              {control}
            </FormRow>
          )}
        />
        {date ? (
          <TimeSelector
            value={time}
            onChange={setTime}
            renderTrigger={(open, display, control) => (
              <FormRow icon="clock" label="Time" value={display} onPress={open}>
                {control}
              </FormRow>
            )}
          />
        ) : null}
        <FormInputRow label="Max Events" value={events} onChangeText={(t) => setEvents(digits(t))} placeholder="No limit" keyboardType="number-pad" />
        <FormInputRow label="Max Relays" value={relays} onChangeText={(t) => setRelays(digits(t))} placeholder="No limit" keyboardType="number-pad" />
      </FormGroup>
      <Button label="Save" loading={pending} onPress={() => void save()} />
    </BottomSheet>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    button: { flex: 1, paddingHorizontal: spacing.xs },
    closes: { color: c.textSecondary, fontSize: 14 },
    swimmer: { gap: 4, paddingHorizontal: spacing.sm, paddingVertical: 10 },
    divided: { borderTopColor: c.borderSecondary, borderTopWidth: StyleSheet.hairlineWidth },
    pressed: { backgroundColor: c.bgHover },
    nameRow: { alignItems: "center", flexDirection: "row", gap: 6 },
    name: { color: c.text, flexShrink: 1, fontSize: 16, fontWeight: "600" },
    scratched: { color: c.textTertiary, textDecorationLine: "line-through" },
    entries: { columnGap: 14, flexDirection: "row", flexWrap: "wrap", rowGap: 2 },
    entry: { color: c.textSecondary, fontSize: 14, fontVariant: ["tabular-nums"] },
    time: { alignItems: "center", flexDirection: "row", gap: spacing.sm },
    usePb: { color: c.accent, fontSize: 13, fontWeight: "600" },
    link: { color: c.textSecondary, fontSize: 14, fontWeight: "600" },
    input: { minWidth: 92, textAlign: "right" },
    // TextField leaves room below for a form, which sets it too high in a row.
    inputWrap: { marginBottom: -spacing.sm },
  })
}
