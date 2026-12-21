"use client"

import { useMemo, useState, useTransition } from "react"
import { formatTime, parseTime } from "@/lib/utils"
import Modal from "@/components/ui/Modal"
import ActionIcon from "@/components/ui/ActionIcon"
import { rosterOptionsFromLastFirst } from "@/components/meet/AthletePairingSelect"
import { DialogActions, FormError, type RoundChoice } from "@/components/ui/FormFields"
import IndividualResultFields, { parsePlace, splitCount, type IndividualResultForm } from "./SwimResultFields"
import { deleteMeetSwim, editMeetSwim } from "./meet-swims.actions"

type AthleteOption = { id: string; name: string }

type EditMeetSwimButtonProps = {
  swimId: string
  meetId: string
  meetName: string
  athletes: AthleteOption[]
  athleteId: string
  event: string
  course: string
  date: string
  timeMs: number
  /** The swim's round: prelims, finals or a timed final. */
  round?: RoundChoice
  place?: number
  /** Saved lap time per 50, in order. */
  splits?: string[]
  className?: string
  /** Controlled open state, so the editor can also be opened from elsewhere (e.g. a detail modal). */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** Render only the editor modal (opened via `open`), without the pencil button. */
  hideTrigger?: boolean
}

export default function EditMeetSwimButton({
  swimId,
  meetId,
  meetName,
  athletes,
  athleteId,
  event,
  course,
  date,
  timeMs,
  round = "",
  place,
  splits,
  className,
  open: openProp,
  onOpenChange,
  hideTrigger = false,
}: EditMeetSwimButtonProps) {
  const [openState, setOpenState] = useState(false)
  const open = openProp ?? openState
  const setOpen = onOpenChange ?? setOpenState
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const roster = useMemo(() => rosterOptionsFromLastFirst(athletes), [athletes])

  const initialForm = (): IndividualResultForm => ({
    athleteId,
    event,
    course,
    time: formatTime(timeMs),
    date,
    round,
    place: place != null ? String(place) : "",
    splits: splits ?? [],
  })
  const [form, setForm] = useState<IndividualResultForm>(initialForm)

  // Reset the form each time the modal opens, whether from the pencil or from outside.
  const [wasOpen, setWasOpen] = useState(false)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setForm(initialForm())
      setError(null)
    }
  }

  function updateForm(update: (f: IndividualResultForm) => IndividualResultForm) {
    setForm(update)
    setError(null)
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.athleteId) return setError("Pick a swimmer")
    const nextTimeMs = Math.round(parseTime(form.time))
    if (!Number.isFinite(nextTimeMs) || nextTimeMs <= 0) return setError("Enter a time like 58.32 or 1:02.34")
    const nextPlace = parsePlace(form.place)
    if (nextPlace === null) return setError("Place must be a whole number from 1")

    setError(null)
    startTransition(async () => {
      try {
        await editMeetSwim(swimId, {
          athleteId: form.athleteId,
          event: form.event,
          course: form.course,
          date: form.date,
          meet: meetName,
          meetId,
          timeMs: nextTimeMs,
          round: form.round,
          place: nextPlace ?? null,
          splits: form.splits.slice(0, splitCount(form.event)),
        })
        setOpen(false)
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to save swim")
      }
    })
  }

  function handleDelete() {
    setError(null)
    startTransition(async () => {
      try {
        await deleteMeetSwim(swimId)
        setOpen(false)
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to delete swim")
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
          aria-label="Edit swim"
        >
          <ActionIcon kind="edit" className="h-4 w-4" />
        </button>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        closeDisabled={isPending}
        title="Edit swim"
        description={meetName}
        maxWidth="md"
        onSubmit={handleSubmit}
        footer={
          <DialogActions
            onCancel={() => setOpen(false)}
            pending={isPending}
            submitLabel="Save swim"
            submitDisabled={!form.time.trim()}
            onDelete={handleDelete}
            deletePrompt="Delete this swim?"
          />
        }
      >
        <IndividualResultFields form={form} setForm={updateForm} roster={roster} idPrefix="edit-swim" />
        <FormError>{error}</FormError>
      </Modal>
    </>
  )
}
