"use client"

import type { ReactNode } from "react"
import { useMemo, useState, useTransition } from "react"
import { isValidSignupEntryTime } from "@/lib/meet/meet-signup"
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
  entryRowClass,
  entryRowEventClass,
  type RoundChoice,
} from "@/components/ui/FormFields"
import { addIndividualSheetEntry, upsertRelayEntry } from "./meet-entries.actions"
import { INDIVIDUAL_SWIM_EVENTS, RELAY_SWIM_EVENTS } from "@swimbuzz/shared"

type AthleteOption = { id: string; name: string; gender?: "M" | "F" }

type Legs = [string, string, string, string]

const TYPE_CHOICES = [
  { value: "individual", label: "Individual" },
  { value: "relay", label: "Relay" },
] as const

export default function AddIndividualEntryButton({
  meetId,
  athletes,
  eventOptions,
  trigger,
}: {
  meetId: string
  athletes: AthleteOption[]
  /** The meet's individual events, from its order of events; every event when it has none. */
  eventOptions?: string[]
  /** Custom trigger; receives the function that opens the dialog. */
  trigger?: (open: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [type, setType] = useState<"individual" | "relay">("individual")

  const blank = () => ({
    athleteId: "",
    event: "",
    round: "" as RoundChoice,
    seedTime: "",
    relayEvent: RELAY_SWIM_EVENTS[0] as string,
    gender: "F" as "F" | "M" | "X",
    legs: ["", "", "", ""] as Legs,
  })
  const [form, setForm] = useState(blank)
  const update = (patch: Partial<ReturnType<typeof blank>>) => {
    setForm((f) => ({ ...f, ...patch }))
    setError(null)
  }

  const events = eventOptions && eventOptions.length > 0 ? eventOptions : INDIVIDUAL_SWIM_EVENTS
  const roster = useMemo(() => rosterOptionsFromLastFirst(athletes), [athletes])

  function openModal() {
    setForm(blank())
    setError(null)
    setOpen(true)
  }

  const seed = form.seedTime.trim() || "NT"
  const seedValid = isValidSignupEntryTime(seed)
  const individualValid = form.athleteId !== "" && form.event !== "" && seedValid
  const relayValid = form.legs.every(Boolean) && new Set(form.legs).size === 4 && seedValid

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!seedValid) return setError("Enter a seed like 58.32 or 1:02.34, or NT")

    if (type === "individual") {
      if (!form.athleteId || !form.event) return setError("Pick a swimmer and an event")
      startTransition(async () => {
        try {
          await addIndividualSheetEntry(meetId, {
            athleteId: form.athleteId,
            event: form.event,
            round: form.round,
            seedTime: seed,
          })
          setOpen(false)
        } catch (err) {
          setError(err instanceof Error ? err.message : "Failed to save entry")
        }
      })
      return
    }

    if (new Set(form.legs).size !== 4 || form.legs.some((id) => !id)) {
      return setError("Pick four different swimmers")
    }
    startTransition(async () => {
      try {
        const saved = await upsertRelayEntry(meetId, {
          event: form.relayEvent,
          relayLetter: "A",
          relayRound: form.round,
          gender: form.gender,
          legs: form.legs.map((athleteId, i) => ({ leg: i + 1, athleteId })),
          seedTime: seed,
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
          Add entry
        </button>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        closeDisabled={isPending}
        title="Add Entry"
        description="Enter a swimmer or relay in an event."
        maxWidth="md"
        onSubmit={handleSubmit}
        footer={
          <DialogActions
            onCancel={() => setOpen(false)}
            pending={isPending}
            submitLabel="Add entry"
            pendingLabel="Adding…"
            submitDisabled={type === "individual" ? !individualValid : !relayValid}
          />
        }
      >
        <ChoiceToggle
          ariaLabel="Entry type"
          value={type}
          onChange={(next) => {
            setType(next)
            setError(null)
          }}
          options={TYPE_CHOICES}
        />

        {type === "individual" ? (
          <>
            <Field label="Swimmer" required>
              <AthletePairingSelect
                value={form.athleteId}
                roster={roster}
                onChange={(athleteId) => update({ athleteId })}
                label="Swimmer"
                placeholder="Search swimmers…"
              />
            </Field>
            <FieldRow className={entryRowClass}>
              <Field label="Event" htmlFor="add-entry-event" required className={entryRowEventClass}>
                <SelectField
                  id="add-entry-event"
                  value={form.event}
                  onChange={(event) => update({ event })}
                  options={events}
                  placeholder="Choose…"
                />
              </Field>
              <Field label="Round" htmlFor="add-entry-round">
                <SelectField
                  id="add-entry-round"
                  value={form.round}
                  onChange={(round) => update({ round: round as RoundChoice })}
                  options={ROUND_CHOICES}
                />
              </Field>
              <Field label="Seed time" htmlFor="add-entry-seed">
                <TimeInput
                  id="add-entry-seed"
                  placeholder="NT"
                  allowNT
                  value={form.seedTime}
                  onChange={(seedTime) => update({ seedTime })}
                />
              </Field>
            </FieldRow>
          </>
        ) : (
          <>
            <FieldRow className="grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <Field label="Relay" htmlFor="add-entry-relay">
                <SelectField
                  id="add-entry-relay"
                  value={form.relayEvent}
                  onChange={(relayEvent) => update({ relayEvent })}
                  options={RELAY_SWIM_EVENTS}
                />
              </Field>
              <Field label="Team" htmlFor="add-entry-team">
                <SelectField
                  id="add-entry-team"
                  value={form.gender}
                  onChange={(gender) => update({ gender: gender as "F" | "M" | "X" })}
                  options={RELAY_GENDER_CHOICES}
                />
              </Field>
            </FieldRow>
            <FieldRow>
              <Field label="Round" htmlFor="add-entry-relay-round">
                <SelectField
                  id="add-entry-relay-round"
                  value={form.round}
                  onChange={(round) => update({ round: round as RoundChoice })}
                  options={ROUND_CHOICES}
                />
              </Field>
              <Field label="Seed time" htmlFor="add-entry-relay-seed">
                <TimeInput
                  id="add-entry-relay-seed"
                  placeholder="NT"
                  allowNT
                  value={form.seedTime}
                  onChange={(seedTime) => update({ seedTime })}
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
                        value={form.legs[i]}
                        roster={roster}
                        onChange={(athleteId) => {
                          const legs = [...form.legs] as Legs
                          legs[i] = athleteId
                          update({ legs })
                        }}
                        label={`Leg ${i + 1} swimmer`}
                        placeholder={`Leg ${i + 1}…`}
                      />
                    </div>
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
