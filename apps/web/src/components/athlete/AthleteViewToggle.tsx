"use client"

import { useOptimistic, useTransition } from "react"
import { STAFF_TITLE_LABELS, type StaffTitle } from "@swimbuzz/shared"
import HoverDetail from "@/components/ui/HoverDetail"
import { ATHLETE_VIEW_ENABLING_EVENT } from "@/lib/athlete/athlete-view"
import { setAthleteView } from "./AthleteViewToggle.actions"

/**
 * Plain self-toggle between a staff member's own staff view and their own
 * athlete view — staff are roster athletes now, so there's no separate
 * "preview as a specific athlete" dimension to pick from anymore.
 */
export default function AthleteViewToggle({
  staffTitle,
  athleteViewEnabled,
  size = "default",
}: {
  staffTitle: StaffTitle
  /** Current state of the ATHLETE_VIEW_COOKIE, so the toggle reflects reality rather than assuming staff view is active. */
  athleteViewEnabled: boolean
  /** "large" matches the hamburger menu's bigger rows. */
  size?: "default" | "large"
}) {
  const [pending, startTransition] = useTransition()
  const [optimisticEnabled, setOptimisticEnabled] = useOptimistic(athleteViewEnabled)
  const staffLabel = STAFF_TITLE_LABELS[staffTitle]

  function handleSetAthleteView(enabled: boolean) {
    if (enabled) window.dispatchEvent(new Event(ATHLETE_VIEW_ENABLING_EVENT))
    startTransition(async () => {
      setOptimisticEnabled(enabled)
      await setAthleteView(enabled)
    })
  }

  const activeClass = "bg-primary-bg text-accent"
  const inactiveClass = "text-foreground-tertiary hover:bg-fill-secondary hover:text-foreground"

  return (
    <div
      className={
        "inline-flex items-center rounded-lg border border-border-secondary bg-background p-0.5 " +
        (size === "large" ? "h-10 text-xs" : "h-9 text-xs")
      }
    >
      <button
        type="button"
        onClick={() => handleSetAthleteView(false)}
        disabled={pending}
        aria-pressed={!optimisticEnabled}
        aria-label={`${staffLabel} View`}
        className={
          "inline-flex h-full items-center justify-center rounded-md font-medium transition-colors disabled:opacity-50 " +
          (size === "large" ? "px-3 " : "px-2.5 ") +
          (optimisticEnabled ? inactiveClass : activeClass)
        }
      >
        <span className="truncate">{staffLabel}</span>
        <HoverDetail label={`${staffLabel} View`} desktopOnly />
      </button>
      <button
        type="button"
        onClick={() => handleSetAthleteView(true)}
        disabled={pending}
        aria-pressed={optimisticEnabled}
        aria-label="Athlete View"
        className={
          "inline-flex h-full items-center justify-center rounded-md font-medium transition-colors disabled:opacity-50 " +
          (size === "large" ? "px-3 " : "px-2.5 ") +
          (optimisticEnabled ? activeClass : inactiveClass)
        }
      >
        Athlete
        <HoverDetail label="Athlete View" desktopOnly />
      </button>
    </div>
  )
}
