import { useMemo, useState } from "react"
import { Alert, StyleSheet, Text, View } from "react-native"
import { useLocalSearchParams, useRouter } from "expo-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { formatZonedInstant, intrasquadEntryName, type IntrasquadEntryInput, type IntrasquadSignup } from "@swimbuzz/shared"
import { readTyped, relayTimesLabel, toggleTyped, typedTimes, type TypedTimes } from "@swimbuzz/shared/intrasquad"
import { Button, ErrorBlock, Screen, usePalette, useToast } from "@swimbuzz/ui"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { api } from "../../../../src/lib/api"
import { AnimatedScrollView, CollapsingTabHeader, useCollapsingHeader } from "../../../../src/components/CollapsingTabHeader"
import { Icon } from "../../../../src/components/Icon"
import { EntryTime, RelayTimes } from "../../../../src/components/intrasquad/EntryTimes"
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
  const [picked, setPicked] = useState<TypedTimes>(() => typedTimes(signup.events, signup.entries))
  const [saving, setSaving] = useState(false)
  const locked = new Set(signup.entries.filter((e) => e.locked).map((e) => e.eventId))
  const closes = signup.closesAt ? formatZonedInstant(signup.closesAt, signup.timeZone) : null
  const groups = [
    { label: "Events", events: signup.events.filter((e) => !e.isRelay), max: signup.maxEvents },
    { label: "Relays", events: signup.events.filter((e) => e.isRelay), max: signup.maxRelays },
  ].filter((group) => group.events.length > 0)

  async function save(entries: IntrasquadEntryInput[]) {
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
    const read = readTyped(signup.events, picked, true)
    if ("error" in read) return Alert.alert(read.error)
    const { entries } = read
    if (entries.length === 0) return Alert.alert("Choose at least one event")
    void save(entries)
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
                const entered = signup.entries.find((e) => e.eventId === event.id)
                const canToggle = signup.open && (on || max == null || count < max)
                const editable = signup.open && !locked.has(event.id)
                const setTimes = (values: string[]) => setPicked((prev) => ({ ...prev, [event.id]: values }))
                return (
                  <View key={event.id}>
                    <PanelRow
                      first={index === 0}
                      title={intrasquadEntryName(event)}
                      onPress={canToggle ? () => setPicked((prev) => toggleTyped(signup.events, prev, event)) : undefined}
                      chevron={false}
                      accessibilityLabel={`${intrasquadEntryName(event)}, ${on ? "selected" : "not selected"}`}
                      left={
                        <View style={[styles.check, on && styles.checkOn]}>
                          {on ? <Icon name="check" size={14} color={c.accent} /> : null}
                        </View>
                      }
                      right={
                        !on ? null : !editable ? (
                          <Text style={styles.fixed}>
                            {event.isRelay ? relayTimesLabel(event, entered?.legMs ?? []) : picked[event.id]![0]}
                          </Text>
                        ) : event.isRelay ? null : (
                          <EntryTime
                            swim={event.event}
                            label={`${event.event} time`}
                            value={picked[event.id]![0]!}
                            known={signup}
                            onChange={(value) => setTimes([value])}
                          />
                        )
                      }
                    />
                    {on && editable && event.isRelay ? (
                      <RelayTimes event={event} values={picked[event.id]!} known={signup} onChange={setTimes} />
                    ) : null}
                  </View>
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
    fixed: { color: c.textSecondary, flexShrink: 1, fontSize: 15, fontVariant: ["tabular-nums"] },
    actions: { gap: spacing.sm },
  })
}
