"use client"

import { useState, useTransition } from "react"
import Modal from "@/components/ui/Modal"
import { DatePicker } from "@/components/ui/CustomDateTimePicker"
import {
  COURSE_CHOICES,
  DialogActions,
  Field,
  FieldRow,
  FormError,
  SelectField,
  TimeInput,
  fieldInputClass,
} from "@/components/ui/FormFields"
import { parseTime } from "@/lib/utils"
import { addAthleteSwim } from "./athlete.actions"
import { INDIVIDUAL_SWIM_EVENTS } from "@swimbuzz/shared"

export default function LogSwimModal({
  open,
  onClose,
  athleteId,
  defaultCourse,
}: {
  open: boolean
  onClose: () => void
  athleteId: string
  defaultCourse: string
}) {
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState({
    event: "50 Free",
    course: defaultCourse,
    time: "",
    date: new Date().toLocaleDateString("en-CA"),
    meet: "",
  })
  const [prevOpen, setPrevOpen] = useState(open)

  // Each open starts on the course the sidebar is showing, with a blank time.
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setForm((f) => ({ ...f, course: defaultCourse, time: "" }))
      setError(null)
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.time) return
    const timeMs = Math.round(parseTime(form.time))
    if (!Number.isFinite(timeMs) || timeMs <= 0) {
      setError("Enter a time like 58.32 or 1:02.34")
      return
    }
    setError(null)
    startTransition(async () => {
      try {
        await addAthleteSwim({
          athleteId,
          event: form.event,
          course: form.course,
          date: form.date,
          meet: form.meet,
          timeMs,
        })
        onClose()
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to save swim")
      }
    })
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      closeDisabled={isPending}
      title="Log a swim"
      description="Manual swims can be deleted from the history later."
      maxWidth="md"
      onSubmit={handleSubmit}
      footer={
        <DialogActions
          onCancel={onClose}
          pending={isPending}
          submitLabel="Log swim"
          submitDisabled={!form.time}
        />
      }
    >
      <FieldRow className="grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Field label="Event" htmlFor="log-event">
          <SelectField
            id="log-event"
            value={form.event}
            onChange={(event) => setForm((f) => ({ ...f, event }))}
            options={INDIVIDUAL_SWIM_EVENTS}
          />
        </Field>
        <Field label="Course" htmlFor="log-course">
          <SelectField
            id="log-course"
            value={form.course}
            onChange={(course) => setForm((f) => ({ ...f, course }))}
            options={COURSE_CHOICES}
          />
        </Field>
      </FieldRow>
      <FieldRow>
        <Field label="Time" htmlFor="log-time" required>
          <TimeInput
            id="log-time"
            value={form.time}
            onChange={(time) => {
              setForm((f) => ({ ...f, time }))
              setError(null)
            }}
          />
        </Field>
        <Field label="Date">
          <DatePicker value={form.date} onChange={(date) => setForm((f) => ({ ...f, date }))} ariaLabel="Date" />
        </Field>
      </FieldRow>
      <Field label="Meet" htmlFor="log-meet">
        <input
          id="log-meet"
          type="text"
          placeholder="Optional"
          value={form.meet}
          onChange={(e) => setForm((f) => ({ ...f, meet: e.target.value }))}
          className={fieldInputClass}
        />
      </Field>
      <FormError>{error}</FormError>
    </Modal>
  )
}
