"use client"

import type { ReactNode } from "react"
import { useMemo, useState, useTransition } from "react"
import Modal from "@/components/ui/Modal"
import AthletePairingSelect, { rosterOptionsFromLastFirst } from "@/components/meet/AthletePairingSelect"
import { DialogActions, Field, FormError } from "@/components/ui/FormFields"
import { athleteHasRosterSummaryEntry } from "@/lib/meet/meet-signup"
import type { SheetEntry } from "@/lib/meet/meet-sheet-summary"
import { addRosterOnlyEntry } from "./meet-entries.actions"

type AthleteOption = { id: string; name: string }

export default function AddToRosterSummaryButton({
  meetId,
  athletes,
  rosterSummaryEntries,
  trigger,
}: {
  meetId: string
  athletes: AthleteOption[]
  rosterSummaryEntries: SheetEntry[]
  /** Custom trigger; receives the function that opens the dialog. */
  trigger?: (open: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [athleteId, setAthleteId] = useState("")

  const addable = useMemo(
    () =>
      rosterOptionsFromLastFirst(
        athletes.filter((a) => !athleteHasRosterSummaryEntry(rosterSummaryEntries, a.id))
      ),
    [athletes, rosterSummaryEntries]
  )

  function openModal() {
    setAthleteId("")
    setError(null)
    setOpen(true)
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!athleteId) return
    setError(null)
    startTransition(async () => {
      try {
        await addRosterOnlyEntry(meetId, athleteId)
        setOpen(false)
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to add athlete")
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
          Add to team summary
        </button>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        closeDisabled={isPending}
        title="Add to Team Summary"
        description="For an athlete who's coming to the meet but not swimming."
        maxWidth="md"
        onSubmit={handleSubmit}
        footer={
          <DialogActions
            onCancel={() => setOpen(false)}
            pending={isPending}
            submitLabel="Add athlete"
            pendingLabel="Adding…"
            submitDisabled={!athleteId}
          />
        }
      >
        {addable.length === 0 ? (
          <p className="rounded-lg border border-border bg-fill px-3 py-3 text-center text-sm text-foreground-secondary">
            Everyone on the roster is already on the team summary.
          </p>
        ) : (
          <Field label="Athlete" required>
            <AthletePairingSelect
              value={athleteId}
              roster={addable}
              onChange={(id) => {
                setAthleteId(id)
                setError(null)
              }}
              label="Athlete"
              placeholder="Search athletes…"
            />
          </Field>
        )}
        <FormError>{error}</FormError>
      </Modal>
    </>
  )
}
