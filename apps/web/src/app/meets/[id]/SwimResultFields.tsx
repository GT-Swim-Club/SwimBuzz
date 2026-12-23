"use client"

import { DatePicker } from "@/components/ui/CustomDateTimePicker"
import AthletePairingSelect from "@/components/meet/AthletePairingSelect"
import type { RosterPairingOption } from "@/components/meet/AthletePairingProvider"
import {
  Field,
  FieldRow,
  ROUND_CHOICES,
  SelectField,
  TimeInput,
  fieldInputClass,
  type RoundChoice,
} from "@/components/ui/FormFields"
import { INDIVIDUAL_SWIM_EVENTS } from "@swimbuzz/shared"

export type IndividualResultForm = {
  athleteId: string
  event: string
  /** Not a field: a new swim takes the meet's course, an edited one keeps its own. */
  course: string
  time: string
  date: string
  round: RoundChoice
  place: string
  splits: string[]
}

/** Round, time and place share one row; on phones the round sits on its own above the other two. */
export const resultRowClass = "grid-cols-[minmax(0,1fr)_72px] sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_72px]"
export const resultRoundClass = "col-span-2 sm:col-span-1"

/** One box per 50 for races of 100 and up ("200 Free" → 4); none for a 50. */
export function splitCount(event: string): number {
  const distance = parseInt(event, 10)
  return Number.isFinite(distance) && distance >= 100 ? Math.floor(distance / 50) : 0
}

/** A place typed in the form: a whole number from 1, or undefined when blank; null when invalid. */
export function parsePlace(raw: string): number | undefined | null {
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  const place = Number(trimmed)
  return Number.isInteger(place) && place > 0 ? place : null
}

export function PlaceInput({ value, onChange, id }: { value: string; onChange: (place: string) => void; id?: string }) {
  return (
    <input
      id={id}
      type="number"
      inputMode="numeric"
      min={1}
      step={1}
      placeholder="—"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`${fieldInputClass} tabular-nums`}
    />
  )
}

/** A box per 50, labelled with its distance, for lap times or the running time at each mark. */
export function SplitsInput({
  count,
  splits,
  onChange,
}: {
  count: number
  splits: string[]
  onChange: (splits: string[]) => void
}) {
  if (count === 0) return null
  return (
    <Field label="Splits" hint="Each 50's time, or the running time at each mark. Optional.">
      <div className="grid grid-cols-4 gap-2">
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="relative">
            <span className="pointer-events-none absolute left-2 top-1 text-[10px] font-medium tabular-nums text-foreground-tertiary">
              {(i + 1) * 50}
            </span>
            <input
              aria-label={`${(i + 1) * 50} split`}
              inputMode="decimal"
              autoComplete="off"
              placeholder="—"
              value={splits[i] ?? ""}
              onChange={(e) => {
                const next = Array.from({ length: count }, (_, j) => splits[j] ?? "")
                next[i] = e.target.value
                onChange(next)
              }}
              className={`${fieldInputClass} !h-11 !px-2 pt-3 text-center font-mono tabular-nums`}
            />
          </div>
        ))}
      </div>
    </Field>
  )
}

/**
 * An individual meet result's fields, shared by the Add swim result and Edit swim dialogs:
 * swimmer, event and date, round, time and place, then a split per 50. The course isn't asked for,
 * since the meet already has one.
 */
export default function IndividualResultFields({
  form,
  setForm,
  roster,
  idPrefix,
}: {
  form: IndividualResultForm
  setForm: (update: (form: IndividualResultForm) => IndividualResultForm) => void
  roster: RosterPairingOption[]
  idPrefix: string
}) {
  const events = INDIVIDUAL_SWIM_EVENTS.includes(form.event as (typeof INDIVIDUAL_SWIM_EVENTS)[number])
    ? INDIVIDUAL_SWIM_EVENTS
    : [form.event, ...INDIVIDUAL_SWIM_EVENTS]
  return (
    <>
      <Field label="Swimmer" required>
        <AthletePairingSelect
          value={form.athleteId}
          roster={roster}
          onChange={(athleteId) => setForm((f) => ({ ...f, athleteId }))}
          label="Swimmer"
          placeholder="Search swimmers…"
        />
      </Field>
      <FieldRow>
        <Field label="Event" htmlFor={`${idPrefix}-event`}>
          <SelectField
            id={`${idPrefix}-event`}
            value={form.event}
            onChange={(event) => setForm((f) => ({ ...f, event }))}
            options={events}
          />
        </Field>
        <Field label="Date" required>
          <DatePicker
            value={form.date}
            onChange={(date) => setForm((f) => ({ ...f, date }))}
            ariaLabel="Date"
            required
            clearable
          />
        </Field>
      </FieldRow>
      <FieldRow className={resultRowClass}>
        <Field label="Round" htmlFor={`${idPrefix}-round`} className={resultRoundClass}>
          <SelectField
            id={`${idPrefix}-round`}
            value={form.round}
            onChange={(round) => setForm((f) => ({ ...f, round: round as RoundChoice }))}
            options={ROUND_CHOICES}
          />
        </Field>
        <Field label="Time" htmlFor={`${idPrefix}-time`} required>
          <TimeInput
            id={`${idPrefix}-time`}
            required
            value={form.time}
            onChange={(time) => setForm((f) => ({ ...f, time }))}
          />
        </Field>
        <Field label="Place" htmlFor={`${idPrefix}-place`}>
          <PlaceInput
            id={`${idPrefix}-place`}
            value={form.place}
            onChange={(place) => setForm((f) => ({ ...f, place }))}
          />
        </Field>
      </FieldRow>
      <SplitsInput
        count={splitCount(form.event)}
        splits={form.splits}
        onChange={(splits) => setForm((f) => ({ ...f, splits }))}
      />
    </>
  )
}
