"use client"

import type { ReactNode } from "react"
import { useMemo, useState, useTransition } from "react"
import { parseTime } from "@/lib/utils"
import Modal from "@/components/ui/Modal"
import AthletePairingSelect, { rosterOptionsFromLastFirst } from "@/components/meet/AthletePairingSelect"
import {
  ChoiceToggle,
  DialogActions,
  Field,
  FieldRow,
  FormError,
  RELAY_GENDER_CHOICES,
  ROUND_CHOICES,
  SelectField,
  TimeInput,
  type RoundChoice,
} from "@/components/ui/FormFields"
import IndividualResultFields, {
  PlaceInput,
  parsePlace,
  resultRoundClass,
  resultRowClass,
  splitCount,
  type IndividualResultForm,
} from "./SwimResultFields"
import { addMeetSwim } from "./meet-swims.actions"
import { upsertRelayEntry } from "./meet-entries.actions"
import { RELAY_SWIM_EVENTS } from "@swimbuzz/shared"

type AthleteOption = { id: string; name: string; gender?: "M" | "F" }

type Legs = [string, string, string, string]

type RelayForm = {
  event: string
  gender: "F" | "M" | "X"
  round: RoundChoice
  legs: Legs
  splits: Legs
  time: string
  place: string
}

const TYPE_CHOICES = [
  { value: "individual", label: "Individual" },
  { value: "relay", label: "Relay" },
] as const

export default function AddResultButton({
  meetId,
  meetName,
  defaultCourse,
  defaultDate,
  athletes,
  trigger,
}: {
  meetId: string
  meetName: string
  defaultCourse: string
  defaultDate: string
  athletes: AthleteOption[]
  /** Custom trigger; receives the function that opens the dialog. */
  trigger?: (open: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [type, setType] = useState<"individual" | "relay">("individual")
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  const blankIndividual = (): IndividualResultForm => ({
    athleteId: "",
    event: "50 Free",
    course: defaultCourse,
    time: "",
    date: defaultDate,
    round: "",
    place: "",
    splits: [],
  })
  const blankRelay = (): RelayForm => ({
    event: RELAY_SWIM_EVENTS[0],
    gender: "F",
    round: "",
    legs: ["", "", "", ""],
    splits: ["", "", "", ""],
    time: "",
    place: "",
  })

  const [form, setForm] = useState<IndividualResultForm>(blankIndividual)
  const [relay, setRelay] = useState<RelayForm>(blankRelay)
  const roster = useMemo(() => rosterOptionsFromLastFirst(athletes), [athletes])

  function openModal() {
    setForm(blankIndividual())
    setRelay(blankRelay())
    setError(null)
    setOpen(true)
  }

  function updateForm(update: (f: IndividualResultForm) => IndividualResultForm) {
    setForm(update)
    setError(null)
  }
  function updateRelay(update: (f: RelayForm) => RelayForm) {
    setRelay(update)
    setError(null)
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    if (type === "individual") {
      const place = parsePlace(form.place)
      if (place === null) return setError("Place must be a whole number from 1")
      if (!form.athleteId) return setError("Pick a swimmer")
      const timeMs = Math.round(parseTime(form.time))
      if (!Number.isFinite(timeMs) || timeMs <= 0) return setError("Enter a time like 58.32 or 1:02.34")

      startTransition(async () => {
        try {
          await addMeetSwim({
            athleteId: form.athleteId,
            event: form.event,
            course: form.course,
            date: form.date,
            meet: meetName,
            meetId,
            timeMs,
            round: form.round,
            splits: form.splits.slice(0, splitCount(form.event)),
            place,
          })
          setOpen(false)
        } catch (err) {
          setError(err instanceof Error ? err.message : "Failed to save swim")
        }
      })
      return
    }

    const place = parsePlace(relay.place)
    if (place === null) return setError("Place must be a whole number from 1")
    if (relay.legs.some((id) => !id) || new Set(relay.legs).size !== 4) {
      return setError("Pick four different swimmers")
    }

    startTransition(async () => {
      try {
        const saved = await upsertRelayEntry(meetId, {
          event: relay.event,
          relayLetter: "A",
          relayRound: relay.round,
          gender: relay.gender,
          legs: relay.legs.map((athleteId, i) => ({
            leg: i + 1,
            athleteId,
            splitTime: relay.splits[i].trim() || undefined,
          })),
          resultTime: relay.time,
          resultPlace: place,
        })
        // A relay being edited in the relay builder comes back as an error, not a throw.
        if (!saved.ok) {
          setError(saved.error)
          return
        }
        setOpen(false)
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to save relay")
      }
    })
  }

  const time = type === "individual" ? form.time : relay.time

  return (
    <>
      {trigger ? (
        trigger(openModal)
      ) : (
        <button
          type="button"
          onClick={openModal}
          disabled={athletes.length === 0}
          className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs transition-colors hover:bg-background-hover disabled:opacity-40"
        >
          Add swim
        </button>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        closeDisabled={isPending}
        title="Add swim result"
        description={meetName}
        maxWidth="md"
        onSubmit={handleSubmit}
        footer={
          <DialogActions
            onCancel={() => setOpen(false)}
            pending={isPending}
            submitLabel="Save result"
            submitDisabled={!time.trim()}
          />
        }
      >
        <ChoiceToggle
          ariaLabel="Result type"
          value={type}
          onChange={(next) => {
            setType(next)
            setError(null)
          }}
          options={TYPE_CHOICES}
        />

        {type === "individual" ? (
          <IndividualResultFields form={form} setForm={updateForm} roster={roster} idPrefix="add-result" />
        ) : (
          <>
            <FieldRow className="grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <Field label="Relay" htmlFor="add-relay-event">
                <SelectField
                  id="add-relay-event"
                  value={relay.event}
                  onChange={(event) => updateRelay((f) => ({ ...f, event }))}
                  options={RELAY_SWIM_EVENTS}
                />
              </Field>
              <Field label="Team" htmlFor="add-relay-team">
                <SelectField
                  id="add-relay-team"
                  value={relay.gender}
                  onChange={(gender) => updateRelay((f) => ({ ...f, gender: gender as RelayForm["gender"] }))}
                  options={RELAY_GENDER_CHOICES}
                />
              </Field>
            </FieldRow>
            <FieldRow className={resultRowClass}>
              <Field label="Round" htmlFor="add-relay-round" className={resultRoundClass}>
                <SelectField
                  id="add-relay-round"
                  value={relay.round}
                  onChange={(round) => updateRelay((f) => ({ ...f, round: round as RoundChoice }))}
                  options={ROUND_CHOICES}
                />
              </Field>
              <Field label="Time" htmlFor="add-relay-time" required>
                <TimeInput
                  id="add-relay-time"
                  required
                  placeholder="3:21.45"
                  value={relay.time}
                  onChange={(time) => updateRelay((f) => ({ ...f, time }))}
                />
              </Field>
              <Field label="Place" htmlFor="add-relay-place">
                <PlaceInput
                  id="add-relay-place"
                  value={relay.place}
                  onChange={(place) => updateRelay((f) => ({ ...f, place }))}
                />
              </Field>
            </FieldRow>
            <Field label="Swimmers" required>
              <div className="space-y-2">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-fill text-xs font-medium tabular-nums text-foreground-secondary">
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <AthletePairingSelect
                        value={relay.legs[i]}
                        roster={roster}
                        onChange={(athleteId) =>
                          updateRelay((f) => {
                            const legs = [...f.legs] as Legs
                            legs[i] = athleteId
                            return { ...f, legs }
                          })
                        }
                        label={`Leg ${i + 1} swimmer`}
                        placeholder={`Leg ${i + 1}…`}
                      />
                    </div>
                    <TimeInput
                      ariaLabel={`Leg ${i + 1} split`}
                      placeholder="Split"
                      value={relay.splits[i]}
                      onChange={(split) =>
                        updateRelay((f) => {
                          const splits = [...f.splits] as Legs
                          splits[i] = split
                          return { ...f, splits }
                        })
                      }
                      className="!w-24 shrink-0"
                    />
                  </div>
                ))}
              </div>
            </Field>
          </>
        )}
        <FormError>{error}</FormError>
      </Modal>
    </>
  )
}
