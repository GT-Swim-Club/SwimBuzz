import { useMemo, useState } from "react"
import { Alert, Pressable, StyleSheet, Text, View } from "react-native"
import { useLocalSearchParams, useRouter } from "expo-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { formatTime, formatZonedInstant, parseTypedTime, type IntrasquadSignup } from "@swimbuzz/shared"
import { Button, ErrorBlock, Screen, TextField, usePalette, useToast } from "@swimbuzz/ui"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { api } from "../../../../src/lib/api"
import { AnimatedScrollView, CollapsingTabHeader, useCollapsingHeader } from "../../../../src/components/CollapsingTabHeader"
import { Icon } from "../../../../src/components/Icon"
import { PageSkeleton } from "../../../../src/components/ListSkeletons"
import { PageTitle } from "../../../../src/components/PageHeader"
import { EmptyPanel, GroupLabel, Panel, PanelRow } from "../../../../src/components/Panel"
import { useTabBarScrollPadding } from "../../../../src/lib/tab-bar"

export default function MeetSignupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const collapse = useCollapsingHeader({ largeTitle: true })
  const tabBarPad = useTabBarScrollPadding()
  const { data, isPending, error } = useQuery({
    queryKey: ["meet-signup", id] as const,
    queryFn: () => api.getMeetSignup(id as string),
    enabled: Boolean(id),
    // Always the latest: a coach may have changed a time since it was last open.
    staleTime: 0,
    gcTime: 0,
  })
  const header = <CollapsingTabHeader title="Sign Up" header={collapse.header} back={{ fallbackHref: "/meets" }} />

  if (isPending) {
    return (
      <Screen style={{ paddingTop: spacing.md + collapse.progressViewOffset }}>
        <PageSkeleton label="Loading sign-up" />
        {header}
      </Screen>
    )
  }
  return (
    <Screen style={{ paddingTop: 0 }}>
      <AnimatedScrollView
        {...collapse.scrollProps}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ gap: spacing.md, paddingBottom: tabBarPad, paddingTop: collapse.paddingTop }}
      >
        <PageTitle>Sign Up</PageTitle>
        {error ? <ErrorBlock message={error.message} /> : null}
        {data ? (
          data.eligible && (data.open || data.entries.length > 0) ? (
            <SignupForm meetId={id as string} signup={data} />
          ) : (
            <EmptyPanel>Sign-ups are closed.</EmptyPanel>
          )
        ) : null}
      </AnimatedScrollView>
      {header}
    </Screen>
  )
}

function SignupForm({ meetId, signup }: { meetId: string; signup: IntrasquadSignup }) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const router = useRouter()
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [picked, setPicked] = useState<Record<string, string>>(() =>
    Object.fromEntries(signup.entries.map((e) => [e.eventId, e.seedMs != null ? formatTime(e.seedMs) : ""]))
  )
  const [saving, setSaving] = useState(false)
  const locked = new Set(signup.entries.filter((e) => e.locked).map((e) => e.eventId))
  const closes = signup.closesAt ? formatZonedInstant(signup.closesAt, signup.timeZone) : null
  const groups = [
    { label: "Events", events: signup.events.filter((e) => !e.isRelay), max: signup.maxEvents },
    { label: "Relays", events: signup.events.filter((e) => e.isRelay), max: signup.maxRelays },
  ].filter((group) => group.events.length > 0)

  async function save(entries: { eventId: string; seedMs: number | null }[]) {
    setSaving(true)
    try {
      await api.saveMeetSignup(meetId, entries)
      await queryClient.invalidateQueries({ queryKey: ["meet", meetId] })
      showToast(entries.length > 0 ? "Signed up" : "Withdrawn")
      router.back()
    } catch (err) {
      Alert.alert("Could not save", err instanceof Error ? err.message : "Something went wrong")
      setSaving(false)
    }
  }

  function submit() {
    const entries: { eventId: string; seedMs: number | null }[] = []
    for (const event of signup.events) {
      if (!(event.id in picked)) continue
      const seedMs = event.isRelay ? null : parseTypedTime(picked[event.id])
      if (!event.isRelay && seedMs == null) return Alert.alert(`Enter a time for ${event.event}`)
      entries.push({ eventId: event.id, seedMs })
    }
    if (entries.length === 0) return Alert.alert("Choose at least one event")
    void save(entries)
  }

  function toggle(eventId: string) {
    setPicked((prev) => {
      const { [eventId]: had, ...rest } = prev
      return had !== undefined ? rest : { ...prev, [eventId]: "" }
    })
  }

  return (
    <>
      {signup.open && closes ? (
        <Text style={styles.closes}>
          Closes {closes.date}, {closes.time}
        </Text>
      ) : null}
      {groups.map(({ label, events, max }) => {
        const count = events.filter((e) => e.id in picked).length
        return (
          <View key={label}>
            <GroupLabel right={max != null ? <Text style={styles.count}>{`${count} / ${max}`}</Text> : undefined}>{label}</GroupLabel>
            <Panel>
              {events.map((event, index) => {
                const on = event.id in picked
                const best = signup.bests[event.id]
                const canToggle = signup.open && (on || max == null || count < max)
                const editable = signup.open && !locked.has(event.id)
                return (
                  <PanelRow
                    key={event.id}
                    first={index === 0}
                    title={event.event}
                    onPress={canToggle ? () => toggle(event.id) : undefined}
                    chevron={false}
                    accessibilityLabel={`${event.event}, ${on ? "selected" : "not selected"}`}
                    left={
                      <View style={[styles.check, on && styles.checkOn]}>
                        {on ? <Icon name="check" size={14} color={c.accent} /> : null}
                      </View>
                    }
                    right={
                      on && !event.isRelay ? (
                        editable ? (
                          <View style={styles.time}>
                            {best && picked[event.id] !== formatTime(best) ? (
                              <Pressable
                                accessibilityRole="button"
                                hitSlop={8}
                                onPress={() => setPicked((prev) => ({ ...prev, [event.id]: formatTime(best) }))}
                              >
                                <Text style={styles.usePb}>Use PB</Text>
                              </Pressable>
                            ) : null}
                            <View style={styles.inputWrap}><TextField
                              accessibilityLabel={`${event.event} time`}
                              placeholder="Time"
                              keyboardType="numbers-and-punctuation"
                              value={picked[event.id]}
                              onChangeText={(value) => setPicked((prev) => ({ ...prev, [event.id]: value }))}
                              style={styles.input}
                            /></View>
                          </View>
                        ) : (
                          <Text style={styles.fixed}>{picked[event.id]}</Text>
                        )
                      ) : null
                    }
                  />
                )
              })}
            </Panel>
          </View>
        )
      })}
      {signup.open ? (
        <View style={styles.actions}>
          <Button label={signup.entries.length > 0 ? "Save" : "Sign Up"} loading={saving} onPress={submit} />
          {signup.entries.length > 0 ? (
            <Button
              label="Withdraw"
              variant="danger"
              disabled={saving}
              onPress={() =>
                Alert.alert("Withdraw from this meet?", undefined, [
                  { text: "Cancel", style: "cancel" },
                  { text: "Withdraw", style: "destructive", onPress: () => void save([]) },
                ])
              }
            />
          ) : null}
        </View>
      ) : null}
    </>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    closes: { color: c.textSecondary, fontSize: 14 },
    count: { color: c.textTertiary, fontSize: 13, fontVariant: ["tabular-nums"] },
    check: {
      alignItems: "center",
      borderColor: c.border,
      borderRadius: 6,
      borderWidth: 1,
      height: 22,
      justifyContent: "center",
      width: 22,
    },
    checkOn: { backgroundColor: c.primaryBg, borderColor: c.primary },
    time: { alignItems: "center", flexDirection: "row", gap: spacing.sm },
    usePb: { color: c.accent, fontSize: 13, fontWeight: "600" },
    input: { minWidth: 92, textAlign: "right" },
    // TextField leaves room below for a form, which sets it too high in a row.
    inputWrap: { marginBottom: -spacing.sm },
    fixed: { color: c.textSecondary, fontSize: 15, fontVariant: ["tabular-nums"] },
    actions: { gap: spacing.sm },
  })
}
