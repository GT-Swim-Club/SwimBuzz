import { useState } from "react"
import { Alert, View } from "react-native"
import { INDIVIDUAL_SWIM_EVENTS, parseRecordTime } from "@swimbuzz/shared"
import { BottomSheet, Button, usePalette } from "@swimbuzz/ui"
import { spacing } from "@swimbuzz/tokens"
import { api } from "../lib/api"
import { COURSES, type SwimCourse } from "./athlete-swims"
import { DateSelector } from "./DateTimeSelector"
import { FormGroup, FormInputRow, FormRow } from "./FormRows"
import { choiceSection } from "./HeaderMenu"
import { TextToggle } from "./TextToggle"

/** Staff: log one swim by hand on an athlete's profile. */
export function LogSwimSheet({
  athleteId,
  onClose,
  onSaved,
}: {
  athleteId: string
  onClose: () => void
  onSaved: () => Promise<unknown>
}) {
  const c = usePalette()
  const [event, setEvent] = useState<string | null>(null)
  const [course, setCourse] = useState<SwimCourse>("SCY")
  const [time, setTime] = useState("")
  const [date, setDate] = useState("")
  const [saving, setSaving] = useState(false)

  const timeMs = parseRecordTime(time)
  const timeWrong = time.trim() !== "" && timeMs == null

  async function save() {
    if (!event || timeMs == null || !date) return
    setSaving(true)
    try {
      await api.createSwim({ athleteId, event, course, timeMs, date, source: "manual" })
      await onSaved()
      onClose()
    } catch (err) {
      Alert.alert("Could not add swim", err instanceof Error ? err.message : "Something went wrong")
      setSaving(false)
    }
  }

  return (
    <BottomSheet visible dismissible={!saving} onClose={onClose} title="Log swim">
      <TextToggle
        options={COURSES.map((value) => ({ value, label: value }))}
        value={course}
        onChange={setCourse}
        style={{ marginBottom: spacing.sm }}
      />
      <FormGroup>
        <FormRow
          first
          icon="waves"
          label="Event"
          value={event ?? ""}
          placeholder="Choose"
          menu={[choiceSection(INDIVIDUAL_SWIM_EVENTS.map((value) => ({ value, label: value })), event, setEvent)]}
        />
        <FormInputRow
          icon="stopwatch"
          label="Time"
          value={time}
          onChangeText={setTime}
          placeholder="1:23.45"
          keyboardType="numbers-and-punctuation"
          autoCorrect={false}
          maxLength={9}
          style={timeWrong ? { color: c.error } : undefined}
        />
        <DateSelector
          value={date}
          onChange={setDate}
          renderTrigger={(open, display, control) => (
            <FormRow icon="calendar" label="Date" value={display} placeholder="Choose" onPress={open}>
                {control}
              </FormRow>
          )}
        />
      </FormGroup>
      <View>
        <Button
          label="Log swim"
          loading={saving}
          disabled={!event || timeMs == null || !date}
          onPress={() => void save()}
        />
      </View>
    </BottomSheet>
  )
}
