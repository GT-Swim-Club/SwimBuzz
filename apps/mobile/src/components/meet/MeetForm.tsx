import { useMemo, useState } from "react"
import { Alert, Pressable, StyleSheet, Switch, Text, View } from "react-native"
import { useRouter } from "expo-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Button, Screen, ScrollView, usePalette } from "@swimbuzz/ui"
import { radii, spacing, type ColorPalette } from "@swimbuzz/tokens"
import type { UpdateMeetBody } from "@swimbuzz/api"
import {
  DEFAULT_INTRASQUAD_SETTINGS,
  defaultSeason,
  formatSeasonLabel,
  getViewerTimeZone,
  INTRASQUAD_LANE_CHOICES,
  latestSeason,
  seasonFromDate,
  utcToZonedParts,
  zonedDayKey,
  type IntrasquadSettings,
  type MeetSummary,
} from "@swimbuzz/shared"
import { DateSelector, TimeSelector, TimeZoneSelector } from "../DateTimeSelector"
import { FormGroup, FormInputRow, FormRow } from "../FormRows"
import { choiceSection } from "../HeaderMenu"
import { TextToggle } from "../TextToggle"
import { IntrasquadSwitch } from "../IntrasquadSwitch"
import { api } from "../../lib/api"
import { usePushedHeaderInsets } from "../../lib/pushed-header"
import { useTabBarScrollPadding } from "../../lib/tab-bar"

type Course = "SCY" | "LCM" | "SCM"

const pad = (value: number) => String(value).padStart(2, "0")

/** The form's schedule fields, as written on the meet's own calendar and clock. */
function scheduleOf(meet: MeetSummary) {
  const start = utcToZonedParts(new Date(meet.startsAt), meet.timeZone)
  const end = meet.endsAt ? utcToZonedParts(new Date(meet.endsAt), meet.timeZone).dateStr : ""
  return {
    startDate: start.dateStr,
    startTime: meet.hasStartTime ? `${pad(start.hour)}:${pad(start.minute)}` : "",
    endDate: end === start.dateStr ? "" : end,
  }
}

/** An intrasquad's setup as the meet comes with it; null for one that isn't run in the app. */
function setupOf(meet: MeetSummary | undefined): IntrasquadSettings | null {
  const row = (meet as { intrasquad?: IntrasquadSettings | null } | undefined)?.intrasquad
  if (!row) return null
  const { lanes, watches, splits, phoneTiming, teamOne, teamTwo } = row
  return { lanes, watches, splits, phoneTiming, teamOne, teamTwo }
}

/** New meet, or with `meet`, editing its details (only what changed is saved). */
export function MeetForm({ meet: opened }: { meet?: MeetSummary }) {
  // As it was when the form opened, so a refetch while typing never counts as a change to save.
  const [meet] = useState(opened)
  const router = useRouter()
  const queryClient = useQueryClient()
  const tabBarPad = useTabBarScrollPadding()
  const headerInsets = usePushedHeaderInsets()
  const [initial] = useState(() => (meet ? scheduleOf(meet) : { startDate: "", startTime: "", endDate: "" }))
  const [name, setName] = useState(meet?.name ?? "")
  const [location, setLocation] = useState(meet?.location ?? "")
  const [startDate, setStartDate] = useState(initial.startDate)
  const [startTime, setStartTime] = useState(initial.startTime)
  const [endDate, setEndDate] = useState(initial.endDate)
  const [timeZone, setTimeZone] = useState(() => meet?.timeZone || getViewerTimeZone())
  const [course, setCourse] = useState<Course>((meet?.course as Course | undefined) ?? "SCY")
  const [seasonChoice, setSeasonChoice] = useState<string | null>(meet?.season ?? null)
  const [unofficial, setUnofficial] = useState(meet?.unofficial === true)
  const [setup, setSetup] = useState<IntrasquadSettings | null>(() => setupOf(meet))
  const [saving, setSaving] = useState(false)

  const { data: listed = [] } = useQuery({ queryKey: ["seasons"], queryFn: () => api.listSeasons() })
  // The start date's own season, until one is picked; a season with no roster yet can still be chosen.
  const dated = startDate ? seasonFromDate(startDate) : null
  const seasons = [...new Set([...listed, latestSeason(), ...(dated ? [dated] : []), ...(meet ? [meet.season] : [])])].sort().reverse()
  const season = seasonChoice ?? dated ?? defaultSeason(listed) ?? latestSeason()

  // Short course meters is rare enough to offer only to a meet already in it.
  const courses: Course[] = meet?.course === "SCM" ? ["SCY", "LCM", "SCM"] : ["SCY", "LCM"]
  // An end on the start's own day is just a one-day meet.
  const lastDay = endDate && endDate !== startDate ? endDate : ""
  /** Over already: there's nothing to set up. */
  const over = Boolean(lastDay || startDate) && (lastDay || startDate) < zonedDayKey(new Date(), timeZone)

  /** Only what changed; the dates, time and zone go together, as they make up the start and end. */
  function changes(from: MeetSummary): UpdateMeetBody {
    const body: UpdateMeetBody = {}
    if (name.trim() !== from.name) body.name = name.trim()
    if (location.trim() !== (from.location ?? "")) body.location = location.trim() || null
    if (
      startDate !== initial.startDate ||
      startTime !== initial.startTime ||
      lastDay !== initial.endDate ||
      timeZone !== from.timeZone
    ) {
      Object.assign(body, { startDate, startTime: startTime || null, endDate: lastDay || null, timeZone })
    }
    if (course !== from.course) body.course = course
    if (season !== from.season) body.season = season
    if (unofficial !== (from.unofficial === true)) body.unofficial = unofficial
    if (unofficial && setup && JSON.stringify(setup) !== JSON.stringify(setupOf(from))) body.intrasquad = setup
    return body
  }
  const changed = !meet || Object.keys(changes(meet)).length > 0

  async function onSave(existing: MeetSummary) {
    setSaving(true)
    try {
      await api.updateMeet(existing.id, changes(existing))
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["meets"] }),
        queryClient.invalidateQueries({ queryKey: ["meet"] }),
      ])
      router.back()
    } catch (err) {
      Alert.alert("Could not save meet", err instanceof Error ? err.message : "Something went wrong")
      setSaving(false)
    }
  }

  async function onCreate() {
    if (!name.trim() || !startDate) return
    setSaving(true)
    try {
      const created = await api.createMeet({
        name: name.trim(),
        location: location.trim() || null,
        startDate,
        timeZone,
        course,
        unofficial,
        ...(unofficial && setup ? { intrasquad: setup } : null),
        season,
        ...(startTime ? { startTime } : null),
        ...(lastDay ? { endDate: lastDay } : null),
      })
      void queryClient.invalidateQueries({ queryKey: ["meets"] })
      router.replace(`/meets/${created.id}`)
    } catch (err) {
      Alert.alert("Could not create meet", err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Screen style={{ paddingBottom: 0, paddingTop: 0 }}>
      <ScrollView
        {...headerInsets.scrollProps}
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: spacing.md, paddingBottom: tabBarPad, paddingTop: spacing.xs }}
      >
        <FormGroup flush>
          <FormInputRow
            first
            icon="trophy"
            label="Name"
            value={name}
            onChangeText={setName}
            placeholder="GT vs …"
            autoCapitalize="words"
          />
          <FormInputRow
            icon="mapPin"
            label="Location"
            value={location}
            onChangeText={setLocation}
            placeholder="Atlanta, GA"
            autoCapitalize="words"
          />
        </FormGroup>
        <FormGroup flush>
          <DateSelector
            value={startDate}
            onChange={(value) => {
              setStartDate(value)
              if (endDate && value && endDate < value) setEndDate(value)
            }}
            renderTrigger={(open, display, control) => (
              <FormRow first icon="calendar" label="Starts" value={display} placeholder="Choose" onPress={open}>
                {control}
              </FormRow>
            )}
          />
          <DateSelector
            value={endDate}
            onChange={setEndDate}
            optional
            placeholder="Same day"
            min={startDate || undefined}
            renderTrigger={(open, display, control) => (
              <FormRow label="Ends" value={display} placeholder="Same day" onPress={open}>
                {control}
              </FormRow>
            )}
          />
          <TimeSelector
            value={startTime}
            onChange={setStartTime}
            optional
            placeholder="Optional"
            renderTrigger={(open, display, control) => (
              <FormRow icon="clock" label="Start time" value={display} placeholder="Optional" onPress={open}>
                {control}
              </FormRow>
            )}
          />
          <TimeZoneSelector
            label="Time zone"
            value={timeZone}
            onChange={setTimeZone}
            date={startDate}
            renderTrigger={(_, display) => <FormRow label="Time zone" value={display} opensMenu />}
          />
        </FormGroup>
        <FormGroup flush>
          <FormRow first icon="waves" label="Course">
            <TextToggle options={courses.map((value) => ({ value, label: value }))} value={course} onChange={setCourse} style={{ alignSelf: "center", width: courses.length * 75 }} />
          </FormRow>
          <FormRow
            icon="graduationCap"
            label="Season"
            value={formatSeasonLabel(season)}
            menu={[
              choiceSection(
                seasons.map((s) => ({ value: s, label: formatSeasonLabel(s) })),
                season,
                setSeasonChoice
              ),
            ]}
          />
        </FormGroup>
        <IntrasquadSwitch
          compact
          value={unofficial}
          onChange={(on) => {
            setUnofficial(on)
            setSetup(on && !over ? (setupOf(meet) ?? DEFAULT_INTRASQUAD_SETTINGS) : null)
          }}
        />
        {unofficial && setup ? <IntrasquadSetup settings={setup} onChange={setSetup} /> : null}
        <Button
          label={meet ? "Save changes" : "Create meet"}
          loading={saving}
          disabled={!name.trim() || !startDate || !changed || (unofficial && setup != null && !(setup.teamOne.trim() && setup.teamTwo.trim()))}
          onPress={() => void (meet ? onSave(meet) : onCreate())}
        />
      </ScrollView>
    </Screen>
  )
}

const TIMING = [
  { value: "phones", label: "Timers type on their phones" },
  { value: "sheets", label: "Printed timer sheets" },
] as const

/** An intrasquad's teams, lanes and timing. */
function IntrasquadSetup({ settings, onChange }: { settings: IntrasquadSettings; onChange: (settings: IntrasquadSettings) => void }) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const { lanes, watches, splits, phoneTiming } = settings
  const update = (change: Partial<IntrasquadSettings>) => onChange({ ...settings, ...change })
  return (
    <FormGroup flush>
      <FormInputRow
        first
        label="Team 1 (Odd Lanes)"
        value={settings.teamOne}
        onChangeText={(teamOne) => update({ teamOne })}
        maxLength={24}
        autoCapitalize="words"
      />
      <FormInputRow
        label="Team 2 (Even Lanes)"
        value={settings.teamTwo}
        onChangeText={(teamTwo) => update({ teamTwo })}
        maxLength={24}
        autoCapitalize="words"
      />
      <View style={styles.lanes}>
        <Text style={styles.label}>Lanes</Text>
        <View style={styles.laneButtons}>
          {INTRASQUAD_LANE_CHOICES.map((lane) => {
            const on = lanes.includes(lane)
            return (
              <Pressable
                key={lane}
                accessibilityRole="button"
                accessibilityLabel={`Lane ${lane}`}
                accessibilityState={{ selected: on }}
                // Two teams need a lane each.
                disabled={on && lanes.length <= 2}
                onPress={() => update({ lanes: on ? lanes.filter((l) => l !== lane) : [...lanes, lane].sort((a, b) => a - b) })}
                style={[styles.lane, on && styles.laneOn]}
              >
                <Text style={[styles.laneText, on && { color: c.accent }]}>{lane}</Text>
              </Pressable>
            )
          })}
        </View>
      </View>
      <FormRow
        label="Watches per Lane"
        value={String(watches)}
        menu={[choiceSection(["1", "2", "3"].map((n) => ({ value: n, label: n })), String(watches), (n) => update({ watches: Number(n) }))]}
      />
      <FormRow
        label="Timing"
        value={TIMING[phoneTiming ? 0 : 1].label}
        menu={[choiceSection(TIMING, phoneTiming ? "phones" : "sheets", (value) => update({ phoneTiming: value === "phones" }))]}
      />
      <FormRow label="Take Splits">
        <Switch
          accessibilityLabel="Take Splits"
          value={splits}
          onValueChange={(on) => update({ splits: on })}
          trackColor={{ false: c.switchTrack, true: c.primary }}
          thumbColor={c.switchThumb}
        />
      </FormRow>
    </FormGroup>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    lanes: {
      borderTopColor: c.borderSecondary,
      borderTopWidth: StyleSheet.hairlineWidth,
      gap: spacing.xs,
      // Lines up with the rows' labels.
      marginLeft: spacing.sm + 26 + spacing.xs,
      paddingRight: spacing.sm,
      paddingVertical: 10,
    },
    label: { color: c.text, fontSize: 16 },
    laneButtons: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    lane: {
      alignItems: "center",
      borderColor: c.border,
      borderRadius: radii.md,
      borderWidth: 1,
      height: 40,
      justifyContent: "center",
      width: 42,
    },
    laneOn: { backgroundColor: c.primaryBg, borderColor: c.primary },
    laneText: { color: c.textTertiary, fontSize: 15, fontVariant: ["tabular-nums"], fontWeight: "600" },
  })
}
