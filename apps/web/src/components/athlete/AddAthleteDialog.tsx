"use client"

import { useState, useTransition } from "react"
import { formatSeasonLabel } from "@swimbuzz/shared"
import Modal from "@/components/ui/Modal"
import { ChoiceToggle, DialogActions, Field, FieldRow, FormError, fieldInputClass } from "@/components/ui/FormFields"
import SwimCloudIdsInput, { useSwimCloudIdsField } from "@/components/athlete/SwimCloudIdsInput"
import { addAthlete } from "@/app/athletes/AddAthleteButton.actions"

const GENDER_CHOICES: readonly { value: "F" | "M"; label: string }[] = [
  { value: "F", label: "Women" },
  { value: "M", label: "Men" },
]

export type AddedAthlete = { id: string; firstName: string; lastName: string; seasons: string[] }

type Gender = "M" | "F"

const EMPTY_FORM = { firstName: "", lastName: "", preferredName: "", email: "", gender: "" as Gender | "" }

/**
 * The Add athlete form, adding one athlete to `season`'s roster: from the roster's + menu, or
 * prefilled with a results name from the "Pair unmatched athletes" dialog. Each open starts from
 * `initial`.
 */
export default function AddAthleteDialog({
  open,
  onClose,
  season,
  initial,
  onAdded,
}: {
  open: boolean
  onClose: () => void
  season: string
  initial?: { firstName?: string; lastName?: string; gender?: Gender | null }
  onAdded?: (athlete: AddedAthlete) => void
}) {
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const swimCloud = useSwimCloudIdsField()

  // Each open starts fresh from `initial` (set while rendering, so the first frame is already filled).
  const [wasOpen, setWasOpen] = useState(false)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setForm({
        ...EMPTY_FORM,
        firstName: initial?.firstName ?? "",
        lastName: initial?.lastName ?? "",
        gender: initial?.gender ?? "",
      })
      swimCloud.reset()
      setError(null)
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!swimCloud.valid || !form.gender) return
    const gender = form.gender
    setError(null)

    startTransition(async () => {
      try {
        const athlete = await addAthlete({
          firstName: form.firstName,
          lastName: form.lastName,
          preferredName: form.preferredName,
          email: form.email,
          swimCloudIds: swimCloud.allIds,
          gender,
          seasons: [season],
        })
        onAdded?.({
          id: athlete.id,
          firstName: athlete.firstName,
          lastName: athlete.lastName,
          seasons: athlete.seasons,
        })
        onClose()
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to add athlete")
      }
    })
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      closeDisabled={isPending}
      title="Add athlete"
      description={`Adds to the ${formatSeasonLabel(season)} roster.`}
      maxWidth="md"
      onSubmit={handleSubmit}
      footer={
        <DialogActions
          onCancel={onClose}
          pending={isPending}
          submitLabel="Add athlete"
          pendingLabel="Adding…"
          submitDisabled={!swimCloud.valid || !form.gender || !form.firstName.trim() || !form.lastName.trim()}
        />
      }
    >
      <FieldRow className="grid-cols-1 sm:grid-cols-2">
        <Field label="First name" htmlFor="add-athlete-first" required>
          <input
            id="add-athlete-first"
            required
            autoComplete="off"
            value={form.firstName}
            onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))}
            className={fieldInputClass}
          />
        </Field>
        <Field label="Last name" htmlFor="add-athlete-last" required>
          <input
            id="add-athlete-last"
            required
            autoComplete="off"
            value={form.lastName}
            onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))}
            className={fieldInputClass}
          />
        </Field>
      </FieldRow>

      <FieldRow className="grid-cols-1 sm:grid-cols-2">
        <Field label="Preferred name" htmlFor="add-athlete-preferred">
          <input
            id="add-athlete-preferred"
            type="text"
            autoComplete="off"
            placeholder="Optional"
            value={form.preferredName}
            onChange={(e) => setForm((f) => ({ ...f, preferredName: e.target.value }))}
            className={fieldInputClass}
          />
        </Field>
        <Field label="Gender" required>
          <ChoiceToggle
            ariaLabel="Gender"
            value={form.gender}
            onChange={(gender) => setForm((f) => ({ ...f, gender }))}
            options={GENDER_CHOICES}
          />
        </Field>
      </FieldRow>

      <Field label="Email" htmlFor="add-athlete-email">
        <input
          id="add-athlete-email"
          type="email"
          autoComplete="off"
          placeholder="Optional"
          value={form.email}
          onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
          className={fieldInputClass}
        />
      </Field>

      <Field label="SwimCloud ID or URL" htmlFor="add-swimcloud-ids">
        <SwimCloudIdsInput field={swimCloud} id="add-swimcloud-ids" />
      </Field>

      <FormError>{error}</FormError>
    </Modal>
  )
}
