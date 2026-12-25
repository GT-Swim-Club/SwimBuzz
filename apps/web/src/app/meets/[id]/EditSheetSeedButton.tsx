"use client"

import { useState, useTransition } from "react"
import Modal from "@/components/ui/Modal"
import ActionIcon from "@/components/ui/ActionIcon"
import {
  DialogActions,
  Field,
  FieldRow,
  FormError,
  ROUND_CHOICES,
  SelectField,
  TimeInput,
  entryRowClass,
  entryRowEventClass,
  type RoundChoice,
} from "@/components/ui/FormFields"
import { deleteSheetSeed, editSheetSeed } from "./meet-entries.actions"
import { INDIVIDUAL_SWIM_EVENTS } from "@swimbuzz/shared"

const FALLBACK_EVENTS = INDIVIDUAL_SWIM_EVENTS

type EditSheetSeedButtonProps = {
  meetId: string
  athleteId: string
  athleteName: string
  event: string
  seedTime?: string
  timeStatus?: string
  /** The entry's round: prelims, finals or a timed final. */
  round?: RoundChoice
  eventOptions?: string[]
  className?: string
  /** Controlled open state, so the editor can also be opened from elsewhere (e.g. a detail modal). */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** Render only the editor modal (opened via `open`), without the pencil button. */
  hideTrigger?: boolean
}

export default function EditSheetSeedButton({
  meetId,
  athleteId,
  athleteName,
  event,
  seedTime,
  timeStatus,
  round = "",
  eventOptions,
  className,
  open: openProp,
  onOpenChange,
  hideTrigger = false,
}: EditSheetSeedButtonProps) {
  const [openState, setOpenState] = useState(false)
  const open = openProp ?? openState
  const setOpen = onOpenChange ?? setOpenState
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const initialTime = seedTime?.trim() || (timeStatus?.toUpperCase() === "NT" ? "NT" : "")
  const [form, setForm] = useState({ event, round, time: initialTime })
  const loading = isPending

  const events =
    eventOptions && eventOptions.length > 0
      ? eventOptions
      : FALLBACK_EVENTS.includes(event)
        ? FALLBACK_EVENTS
        : [event, ...FALLBACK_EVENTS]

  // Reset the form each time the modal opens, whether from the pencil or from outside.
  const [wasOpen, setWasOpen] = useState(false)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setForm({ event, round, time: initialTime })
      setError(null)
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.event) return

    setError(null)
    startTransition(async () => {
      try {
        await editSheetSeed(meetId, {
          athleteId,
          event,
          newEvent: form.event,
          round: form.round,
          seedTime: form.time.trim() || "NT",
        })
        setOpen(false)
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to save entry")
      }
    })
  }

  function handleDelete() {
    setError(null)
    startTransition(async () => {
      try {
        await deleteSheetSeed(meetId, athleteId, event)
        setOpen(false)
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to delete entry")
      }
    })
  }

  return (
    <>
      {hideTrigger ? null : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={
            className ??
            "rounded p-1 text-foreground-tertiary transition-colors hover:bg-background-hover hover:text-foreground disabled:opacity-50"
          }
          aria-label="Edit roster entry"
        >
          <ActionIcon kind="edit" className="w-4 h-4" />
        </button>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        closeDisabled={loading}
        title="Edit Entry"
        description={athleteName}
        maxWidth="md"
        onSubmit={handleSubmit}
        footer={
          <DialogActions
            onCancel={() => setOpen(false)}
            pending={loading}
            submitLabel="Save entry"
            submitDisabled={!form.event}
            onDelete={handleDelete}
            deletePrompt={`Remove ${athleteName}'s ${event}?`}
          />
        }
      >
        <FieldRow className={entryRowClass}>
          <Field label="Event" htmlFor="edit-seed-event" className={entryRowEventClass}>
            <SelectField
              id="edit-seed-event"
              value={form.event}
              onChange={(next) => setForm((f) => ({ ...f, event: next }))}
              options={events.includes(form.event) ? events : [form.event, ...events]}
            />
          </Field>
          <Field label="Round" htmlFor="edit-seed-round">
            <SelectField
              id="edit-seed-round"
              value={form.round}
              onChange={(next) => setForm((f) => ({ ...f, round: next as RoundChoice }))}
              options={ROUND_CHOICES}
            />
          </Field>
          <Field label="Seed time" htmlFor="edit-seed-time">
            <TimeInput
              id="edit-seed-time"
              placeholder="NT"
              allowNT
              value={form.time}
              onChange={(time) => setForm((f) => ({ ...f, time }))}
            />
          </Field>
        </FieldRow>

        <FormError>{error}</FormError>
      </Modal>
    </>
  )
}
