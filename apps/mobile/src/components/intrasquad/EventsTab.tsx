import { useState } from "react"
import { Alert, View } from "react-native"
import { intrasquadEventChoices, intrasquadEventName, type IntrasquadEventItem } from "@swimbuzz/shared"
import { spacing } from "@swimbuzz/tokens"
import { Button } from "@swimbuzz/ui"
import { FormGroup, FormRow } from "../FormRows"
import { choiceSection } from "../HeaderMenu"
import { Panel, PanelRow } from "../Panel"
import { ButtonRow, EventBadge, RowIcon, type RunProps } from "./ui"

const GENDERS = [
  { value: "X", label: "Mixed" },
  { value: "WM", label: "Women & Men" },
  { value: "F", label: "Women" },
  { value: "M", label: "Men" },
] as const

export function EventsTab({ state, run, pending }: RunProps) {
  const [event, setEvent] = useState("")
  const [gender, setGender] = useState<(typeof GENDERS)[number]["value"]>("X")
  const locked = state.heatSheetFinal
  const choices = intrasquadEventChoices(state.course)
  const missing = choices.filter((name) => !state.events.some((e) => e.event === name))
  /** The events with a place in the order, which can be moved within it. */
  const ordered = state.events.filter((e) => e.number > 0).length

  async function add(names: string[]) {
    const genders = gender === "WM" ? (["F", "M"] as const) : ([gender] as const)
    const events = names.flatMap((name) => genders.map((g) => ({ event: name, gender: g })))
    if (await run({ type: "addEvents", events })) setEvent("")
  }

  function move(index: number, by: number) {
    const ids = state.events.map((e) => e.id)
    const [id] = ids.splice(index, 1)
    ids.splice(index + by, 0, id!)
    void run({ type: "orderEvents", eventIds: ids })
  }

  const entered = (e: IntrasquadEventItem) => state.swimmers.filter((s) => s.entries.some((x) => x.eventId === e.id)).length
  const entries = (count: number) => `${count} ${count === 1 ? "entry" : "entries"}`

  function remove(e: IntrasquadEventItem) {
    const command = { type: "removeEvent", eventId: e.id } as const
    if (entered(e) === 0) return void run(command)
    Alert.alert(`Remove ${intrasquadEventName(e)} and its ${entries(entered(e))}?`, undefined, [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => void run(command) },
    ])
  }

  return (
    <View style={{ gap: spacing.md }}>
      {locked ? null : (
        <View style={{ gap: spacing.xs }}>
          <FormGroup flush>
            <FormRow
              first
              icon="eventOrder"
              label="Event"
              value={event}
              placeholder="Choose"
              menu={[choiceSection(choices.map((value) => ({ value, label: value })), event, setEvent)]}
            />
            <FormRow
              label="Gender"
              value={GENDERS.find((g) => g.value === gender)!.label}
              menu={[choiceSection(GENDERS, gender, setGender)]}
            />
          </FormGroup>
          <ButtonRow>
            <Button label="Add" disabled={!event || pending} onPress={() => void add([event])} style={{ flex: 1 }} />
            {missing.length > 0 ? (
              <Button label="Add All" variant="secondary" disabled={pending} onPress={() => void add(missing)} style={{ flex: 1 }} />
            ) : null}
          </ButtonRow>
        </View>
      )}
      {state.events.length > 0 ? (
        <Panel>
          {state.events.map((e, i) => (
            <PanelRow
              key={e.id}
              first={i === 0}
              left={<EventBadge number={e.number} />}
              title={intrasquadEventName(e)}
              subtitle={entered(e) > 0 ? entries(entered(e)) : undefined}
              right={
                locked ? undefined : (
                  <View style={{ flexDirection: "row" }}>
                    {e.number > 0 ? (
                      <>
                        <RowIcon icon="arrowUp" label="Move Up" disabled={i === 0 || pending} onPress={() => move(i, -1)} />
                        <RowIcon icon="arrowDown" label="Move Down" disabled={i === ordered - 1 || pending} onPress={() => move(i, 1)} />
                      </>
                    ) : null}
                    <RowIcon icon="x" label="Remove" disabled={pending} onPress={() => remove(e)} />
                  </View>
                )
              }
            />
          ))}
        </Panel>
      ) : null}
    </View>
  )
}
