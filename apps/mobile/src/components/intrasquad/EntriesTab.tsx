import { useEffect, useMemo, useState, type ReactNode } from "react"
import { Alert, Pressable, StyleSheet, Text, View } from "react-native"
import {
  formatTime,
  intrasquadEntryName,
  intrasquadEventName,
  parseTypedTime,
  utcToZonedParts,
  zonedTimeToUtc,
  type IntrasquadCommand,
  type IntrasquadEventItem,
  type IntrasquadSwimmerItem,
} from "@swimbuzz/shared"
import {
  entriesByEvent,
  entrySeed,
  readTyped,
  seedCheck,
  signupsOpenAt,
  swimmerEntries,
  swimmersByGender,
  toggleTyped,
  typedTimes,
  type ListedEntry,
  type TypedTimes,
} from "@swimbuzz/shared/intrasquad"
import { radii, spacing, type ColorPalette } from "@swimbuzz/tokens"
import { BottomSheet, Button, SheetPresence, usePalette } from "@swimbuzz/ui"
import { DateSelector, TimeSelector } from "../DateTimeSelector"
import { ExpandingSearch } from "../ExpandingSearch"
import { FormGroup, FormInputRow, FormRow } from "../FormRows"
import { Icon } from "../Icon"
import { IntrasquadSwitch } from "../IntrasquadSwitch"
import { EmptyPanel, Panel, PanelRow } from "../Panel"
import { SearchField } from "../SearchField"
import { SegmentedOption, SegmentedToggle } from "../SegmentedToggle"
import { ToolbarButton } from "../TabToolbar"
import { EntryTime, RelayTimes } from "./EntryTimes"
import { Check, Empty, EventBadge, TeamPillFor, type RunProps } from "./ui"

const CHECK_LABELS = { fast: "Faster than best", slow: "Slower than best", none: "No time on record" } as const

const VIEWS = [
  { value: "swimmers", label: "Swimmers", icon: "roster" },
  { value: "events", label: "Events", icon: "eventOrder" },
] as const

type Sheet = { kind: "add" } | { kind: "settings" } | { kind: "swimmer"; athleteId: string }

/** The time now, kept up to date only for when `at` passes. */
function useNowPast(at: string | null): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const wait = at ? Date.parse(at) - Date.now() : NaN
    // Longer than a timer can wait; the page won't be open that long.
    if (!(wait < 2 ** 31)) return
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, wait))
    return () => clearTimeout(timer)
  }, [at])
  return now
}

export function EntriesTab(props: RunProps) {
  const { state, goTo } = props
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [view, setView] = useState<(typeof VIEWS)[number]["value"]>("swimmers")
  const [query, setQuery] = useState("")
  const now = useNowPast(state.settings.signupClosesAt)
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = state.swimmers.filter((s) => words.every((w) => s.name.toLowerCase().includes(w)))
  const open = signupsOpenAt(state.settings, now)
  const noEvents = state.events.length === 0
  const hasSwimmers = state.swimmers.length > 0

  if (noEvents && !hasSwimmers) {
    return <Empty action={{ label: "Add Events", onPress: () => goTo("events") }}>No events yet.</Empty>
  }

  const onEdit = (athleteId: string) => setSheet({ kind: "swimmer", athleteId })
  const actions = (
    <>
      {state.heatSheetFinal ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={open ? "Sign-Ups Open" : "Sign-Ups Closed"}
          accessibilityHint="Opens Sign-Up Settings"
          hitSlop={{ top: 4, bottom: 4 }}
          onPress={() => setSheet({ kind: "settings" })}
          style={({ pressed }) => [styles.signups, pressed && styles.pressed]}
        >
          <View style={[styles.dot, { backgroundColor: open ? c.successText : c.textTertiary }]} />
          <Text style={styles.signupsText}>{open ? "Open" : "Closed"}</Text>
        </Pressable>
      )}
      {noEvents ? null : <ToolbarButton icon="plus" variant="primary" label="Add Swimmer" onPress={() => setSheet({ kind: "add" })} />}
    </>
  )

  return (
    <>
      <View style={{ gap: spacing.sm }}>
        <View style={styles.toolbar}>
          {hasSwimmers ? (
            <>
              <SegmentedToggle selectedIndex={VIEWS.findIndex((v) => v.value === view)} style={styles.toggle}>
                {VIEWS.map((v) => (
                  <SegmentedOption key={v.value} selected={v.value === view} accessibilityLabel={v.label} onPress={() => setView(v.value)}>
                    <Icon name={v.icon} size={18} color={v.value === view ? c.accent : c.textSecondary} />
                  </SegmentedOption>
                ))}
              </SegmentedToggle>
              <ExpandingSearch value={query} onChange={setQuery} placeholder="Search swimmers…" style={styles.search}>
                {actions}
              </ExpandingSearch>
            </>
          ) : (
            <View style={styles.actions}>{actions}</View>
          )}
        </View>
        {shown.length === 0 ? (
          <EmptyPanel>{hasSwimmers ? "No matching swimmers." : "No sign-ups yet."}</EmptyPanel>
        ) : (
          <Panel>
            {view === "swimmers" ? (
              <SwimmerList state={state} swimmers={shown} onEdit={onEdit} />
            ) : (
              <EventList state={state} swimmers={shown} onEdit={onEdit} />
            )}
          </Panel>
        )}
      </View>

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
    </>
  )
}

type ListProps = Pick<RunProps, "state"> & { swimmers: IntrasquadSwimmerItem[]; onEdit: (athleteId: string) => void }

/** What a group of rows is, and how many are in it. */
function Band({ label, count, first, children }: { label: string; count: number; first: boolean; children?: ReactNode }) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  return (
    <View style={[styles.band, !first && styles.divided]}>
      {children}
      <Text numberOfLines={1} accessibilityRole="header" style={[styles.bandText, { flex: 1 }]}>
        {label}
      </Text>
      <Text style={styles.bandText}>{count}</Text>
    </View>
  )
}

function SwimmerList({ state, swimmers, onEdit }: ListProps) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  return swimmersByGender(swimmers).map((group, i) => (
    <View key={group.label}>
      <Band label={group.label} count={group.count} first={i === 0} />
      {group.rows.map((s) => (
        <Pressable
          key={s.athleteId}
          accessibilityRole="button"
          onPress={() => onEdit(s.athleteId)}
          style={({ pressed }) => [styles.swimmer, pressed && styles.pressed]}
        >
          <View style={styles.nameRow}>
            <Text numberOfLines={1} style={[styles.name, s.scratched && styles.scratched]}>
              {s.name}
            </Text>
            <TeamPillFor settings={state.settings} team={s.team} />
          </View>
          <View style={styles.entries}>
            {swimmerEntries(state, s).map((entry) => (
              <View key={entry.event.id} style={styles.entry}>
                <Text style={[styles.entryName, entry.scratched && styles.scratched]}>{entry.shortName}</Text>
                <EntryTimes entry={entry} />
              </View>
            ))}
          </View>
        </Pressable>
      ))}
    </View>
  ))
}

function EventList({ state, swimmers, onEdit }: ListProps) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  return entriesByEvent(state, swimmers).map(({ event, rows, count }, i) => (
    <View key={event.id}>
      <Band label={intrasquadEventName(event)} count={count} first={i === 0}>
        <EventBadge number={event.number} />
      </Band>
      {/* Fastest first, across and then down. */}
      <View style={styles.eventRows}>
        {rows.map((entry) => (
          <Pressable
            key={entry.swimmer.athleteId}
            accessibilityRole="button"
            onPress={() => onEdit(entry.swimmer.athleteId)}
            style={({ pressed }) => [styles.eventSwimmer, pressed && styles.pressed]}
          >
            <View style={styles.nameRow}>
              <Text numberOfLines={1} style={[styles.eventName, entry.scratched && styles.scratched]}>
                {entry.swimmer.name}
              </Text>
              <TeamPillFor settings={state.settings} team={entry.swimmer.team} />
            </View>
            <View style={styles.eventTimes}>
              <EntryTimes entry={entry} />
              {entry.check ? <Text style={styles.check}>{entry.check}</Text> : null}
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  ))
}

/** An entry's time, or a relay's leg times. */
function EntryTimes({ entry }: { entry: ListedEntry }) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  if (entry.legs.length === 0) {
    if (!entry.time) return null
    return <Text style={[styles.time, entry.check != null && { color: c.warningText }, entry.scratched && styles.scratched]}>{entry.time}</Text>
  }
  return (
    <View style={styles.legs}>
      {entry.legs.map((leg, i) => (
        <Text key={i} style={[styles.leg, leg.check != null && { color: c.warningText }, entry.scratched && styles.scratched]}>
          {leg.tag ? <Text style={styles.legTag}>{leg.tag} </Text> : null}
          {leg.time}
        </Text>
      ))}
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
  const [picked, setPicked] = useState<TypedTimes>(() =>
    typedTimes(events, (swimmer?.entries ?? []).map((e) => ({ ...e, seedMs: entrySeed(swimmer!, e.eventId) })))
  )
  const bests = state.bests[athleteId] ?? {}

  async function act(command: IntrasquadCommand) {
    if (await run(command)) onClose()
  }

  function save() {
    const read = readTyped(events, picked, false)
    if ("error" in read) return Alert.alert(read.error)
    void act({ type: "saveSwimmer", athleteId, entries: read.entries })
  }

  const row = (event: IntrasquadEventItem, index: number) => {
    const on = event.id in picked
    const entry = swimmer?.entries.find((e) => e.eventId === event.id)
    const best = bests[event.event]
    const fixed = final && Boolean(entry)
    const seedMs = on && !event.isRelay ? parseTypedTime(picked[event.id]![0]!) : null
    const setTimes = (values: string[]) => setPicked((prev) => ({ ...prev, [event.id]: values }))
    const check = seedMs != null ? seedCheck(seedMs, best) : null
    return (
      <View key={event.id}>
        <PanelRow
          first={index === 0}
          title={intrasquadEntryName(event)}
          subtitle={check ? (best ? `${CHECK_LABELS[check]} (${formatTime(best)})` : CHECK_LABELS[check]) : undefined}
          chevron={false}
          accessibilityLabel={`${intrasquadEntryName(event)}, ${on ? "selected" : "not selected"}`}
          onPress={fixed ? undefined : () => setPicked((prev) => toggleTyped(events, prev, event))}
          left={<Check on={on} disabled={fixed} />}
          right={
            on ? (
              <View style={styles.timeRow}>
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
                {event.isRelay ? null : (
                  <EntryTime
                    swim={event.event}
                    label={`${event.event} time`}
                    value={picked[event.id]![0]!}
                    known={{ bests }}
                    onChange={(value) => setTimes([value])}
                  />
                )}
              </View>
            ) : null
          }
        />
        {on && event.isRelay ? <RelayTimes event={event} values={picked[event.id]!} known={{ bests }} onChange={setTimes} /> : null}
      </View>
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
  const { signupsOpen, signupClosesAt, maxEvents, maxRelays } = state.settings
  const [open, setOpen] = useState(signupsOpen)
  const [initial] = useState(() => (signupClosesAt ? utcToZonedParts(new Date(signupClosesAt), state.timeZone) : null))
  const pad = (n: number) => String(n).padStart(2, "0")
  const [date, setDate] = useState(initial?.dateStr ?? "")
  const [time, setTime] = useState(initial ? `${pad(initial.hour)}:${pad(initial.minute)}` : "23:59")
  const [events, setEvents] = useState(maxEvents?.toString() ?? "")
  const [relays, setRelays] = useState(maxRelays?.toString() ?? "")
  const limit = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text) : null)
  const digits = (text: string) => text.replace(/\D/g, "").slice(0, 2)

  function submit() {
    if (!open || signupsOpen || !state.eventsOrdered) return void save()
    // Opening them again drops the event order.
    Alert.alert("Open sign-ups and clear the event order?", undefined, [
      { text: "Cancel", style: "cancel" },
      { text: "Open Sign-Ups", onPress: () => void save() },
    ])
  }

  async function save() {
    const saved = await run({
      type: "settings",
      // Only when it changes: opening them clears the event order.
      ...(open === signupsOpen ? {} : { signupsOpen: open }),
      signupClosesAt: date ? zonedTimeToUtc(date, time || "23:59", state.timeZone).toISOString() : null,
      maxEvents: limit(events),
      maxRelays: limit(relays),
    })
    if (saved) onClose()
  }

  return (
    <BottomSheet visible onClose={onClose} title="Sign-Up Settings">
      <IntrasquadSwitch
        compact
        label="Sign-Ups Open"
        info={null}
        value={open}
        disabled={pending || (!open && state.events.length === 0)}
        onChange={setOpen}
      />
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
      <Button label="Save" loading={pending} onPress={submit} />
    </BottomSheet>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    toolbar: { alignItems: "center", flexDirection: "row", gap: spacing.xs },
    toggle: { alignSelf: "center" },
    search: { flex: 1, marginBottom: 0 },
    actions: { alignItems: "center", flex: 1, flexDirection: "row", gap: spacing.xs, justifyContent: "flex-end" },
    signups: {
      alignItems: "center",
      backgroundColor: c.bgContainer,
      borderColor: c.border,
      borderRadius: radii.md,
      borderWidth: 1,
      flexDirection: "row",
      gap: 7,
      height: 36,
      paddingHorizontal: 12,
    },
    signupsText: { color: c.text, fontSize: 14, fontWeight: "600" },
    dot: { borderRadius: 4, height: 8, width: 8 },
    divided: { borderTopColor: c.borderSecondary, borderTopWidth: StyleSheet.hairlineWidth },
    band: {
      alignItems: "center",
      backgroundColor: c.fillSecondary,
      flexDirection: "row",
      gap: spacing.xs,
      paddingHorizontal: spacing.sm,
      paddingVertical: 6,
    },
    bandText: { color: c.textSecondary, fontSize: 13, fontVariant: ["tabular-nums"], fontWeight: "600" },
    swimmer: {
      borderTopColor: c.borderSecondary,
      borderTopWidth: StyleSheet.hairlineWidth,
      gap: 6,
      paddingHorizontal: spacing.sm,
      paddingVertical: 10,
    },
    pressed: { backgroundColor: c.bgHover },
    nameRow: { alignItems: "center", flexDirection: "row", gap: 6 },
    name: { color: c.text, flexShrink: 1, fontSize: 16, fontWeight: "600" },
    scratched: { color: c.textTertiary, textDecorationLine: "line-through" },
    // Thirds of the row in every row, so the times line up.
    entries: { flexDirection: "row", flexWrap: "wrap", rowGap: spacing.xs },
    entry: { paddingRight: spacing.xs, width: "33.33%" },
    legs: { columnGap: spacing.xs, flexDirection: "row", flexWrap: "wrap" },
    leg: { color: c.text, fontSize: 14, fontVariant: ["tabular-nums"], fontWeight: "500" },
    legTag: { color: c.textTertiary, fontSize: 11, fontWeight: "600" },
    entryName: { color: c.textSecondary, fontSize: 13 },
    check: { color: c.warningText, fontSize: 13, fontVariant: ["tabular-nums"] },
    time: { color: c.text, fontSize: 15, fontVariant: ["tabular-nums"], fontWeight: "500" },
    eventRows: {
      borderTopColor: c.borderSecondary,
      borderTopWidth: StyleSheet.hairlineWidth,
      flexDirection: "row",
      flexWrap: "wrap",
      paddingVertical: 4,
    },
    eventSwimmer: { gap: 2, minHeight: 44, paddingHorizontal: spacing.sm, paddingVertical: 6, width: "50%" },
    eventName: { color: c.text, flexShrink: 1, fontSize: 15 },
    eventTimes: { alignItems: "baseline", columnGap: spacing.xs, flexDirection: "row", flexWrap: "wrap" },
    timeRow: { alignItems: "center", flexDirection: "row", gap: spacing.sm },
    link: { color: c.textSecondary, fontSize: 14, fontWeight: "600" },
  })
}
