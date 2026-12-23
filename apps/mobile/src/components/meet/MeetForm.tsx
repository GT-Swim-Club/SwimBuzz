import { useState } from "react"
import { Alert } from "react-native"
import { useRouter } from "expo-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Button, Screen, ScrollView } from "@swimbuzz/ui"
import { spacing } from "@swimbuzz/tokens"
import type { UpdateMeetBody } from "@swimbuzz/api"
import {
  defaultSeason,
  formatSeasonLabel,
  getViewerTimeZone,
  latestSeason,
  seasonFromDate,
  utcToZonedParts,
  type MeetSummary,
} from "@swimbuzz/shared"
import { DateSelector, TimeSelector, TimeZoneSelector } from "../DateTimeSelector"
import { FormGroup, FormInputRow, FormRow } from "../FormRows"
import { choiceSection } from "../HeaderMenu"
import { TextToggle } from "../TextToggle"
import { UnofficialMeetSwitch } from "../UnofficialMeetSwitch"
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
        <UnofficialMeetSwitch compact value={unofficial} onChange={setUnofficial} />
        <Button
          label={meet ? "Save changes" : "Create meet"}
          loading={saving}
          disabled={!name.trim() || !startDate || !changed}
          onPress={() => void (meet ? onSave(meet) : onCreate())}
        />
      </ScrollView>
    </Screen>
  )
}
