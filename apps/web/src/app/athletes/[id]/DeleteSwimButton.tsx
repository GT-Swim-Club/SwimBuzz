"use client"

import { useState, useTransition } from "react"
import Modal, { ModalFooter } from "@/components/ui/Modal"
import ActionIcon from "@/components/ui/ActionIcon"
import HoverDetail from "@/components/ui/HoverDetail"
import { deleteAthleteSwim } from "./athlete.actions"
import { dangerButtonClass } from "@/components/ui/pill-styles"

type DeleteSwimButtonProps = {
  swimId: string
  event: string
  course: string
  timeLabel: string
  dateLabel: string
  meet?: string | null
}

export default function DeleteSwimButton({
  swimId,
  event,
  course,
  timeLabel,
  dateLabel,
  meet,
}: DeleteSwimButtonProps) {
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const loading = isPending

  function handleDelete() {
    startTransition(async () => {
      try {
        await deleteAthleteSwim(swimId)
        setOpen(false)
      } catch {
        // swallow — matches prior fetch-based behavior of leaving modal open on failure
      }
    })
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={loading}
        className="relative z-[1] flex rounded p-1 text-foreground-tertiary transition-colors hover:bg-error-bg hover:text-error disabled:opacity-50"
        aria-label="Delete swim"
      >
        <ActionIcon kind="delete" className="w-4 h-4" />
        <HoverDetail label="Delete swim" />
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        closeDisabled={loading}
        title="Delete this swim?"
        description="This can't be undone."
        maxWidth="sm"
        footer={
          <ModalFooter>
            <button
              type="button"
              onClick={() => setOpen(false)}
              disabled={loading}
              className="rounded-lg border border-border-secondary px-4 py-2.5 text-sm font-medium hover:bg-fill-secondary dark:hover:bg-fill-secondary dark:border-border-secondary disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDelete}
              disabled={loading}
              className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-medium ${dangerButtonClass} disabled:opacity-50`}
            >
              {loading ? "Deleting…" : "Delete"}
            </button>
          </ModalFooter>
        }
      >
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-error-bg">
          <ActionIcon kind="delete" className="h-5 w-5 text-error" />
        </div>

        <div className="rounded-xl border border-border-secondary dark:border border-border-secondary bg-fill-secondary dark:bg-background-elevated px-4 py-3">
          <p className="font-medium text-foreground dark:text-foreground">
            {event}{" "}
            <span className="text-foreground-secondary dark:text-foreground-secondary">({course})</span>
          </p>
          <p className="mt-1 font-mono text-lg text-foreground dark:text-foreground">
            {timeLabel}
          </p>
          <p className="mt-1 text-xs text-foreground-tertiary dark:text-foreground-tertiary">
            {dateLabel}
            {meet ? ` · ${meet}` : ""}
          </p>
        </div>
      </Modal>
    </>
  )
}
