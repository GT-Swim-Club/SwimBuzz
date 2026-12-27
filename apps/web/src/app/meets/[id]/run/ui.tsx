"use client"

import type { ButtonHTMLAttributes, ReactNode } from "react"
import { AppIcon } from "@/components/ui/AppIcon"
import HoverDetail from "@/components/ui/HoverDetail"
import Modal, { ModalFooter } from "@/components/ui/Modal"
import { dangerButtonClass } from "@/components/ui/pill-styles"
import { TeamPillToneFor } from "./team-tone"
import { intrasquadEventName, type IconName, type IntrasquadCommand, type IntrasquadEventItem, type IntrasquadState } from "@swimbuzz/shared"
import { type RunTab } from "@swimbuzz/shared/intrasquad"

/** What every tab gets: the meet as it stands, and a way to change it. */
export type RunProps = {
  state: IntrasquadState
  /**
   * Send a command. One that can be shown straight away resolves at once, and is undone with the
   * error shown if it fails to save; the rest resolve when saved, false if they weren't.
   */
  run: (command: IntrasquadCommand) => Promise<boolean>
  /** Waiting on a command that can't be shown until it's saved. */
  pending: boolean
  /** Anything still on its way to the server. */
  saving: boolean
  /** Why the last command failed. */
  error: string | null
  /** Build and save every relay still missing; resolves to why it couldn't, or null. */
  buildRelays: () => Promise<string | null>
  buildingRelays: boolean
  /** Switch to another tab. */
  goTo: (tab: RunTab) => void
}

export const cardClass = "overflow-hidden rounded-xl border border-border bg-background"
/** Heads a group of rows inside a card. */
export const bandClass = "flex items-center gap-2 bg-fill-secondary/60 px-4 py-1.5 text-xs font-medium text-foreground-secondary"
/** A square button in a card's heading; add its colors. */
export const iconButtonClass =
  "relative inline-flex size-[38px] shrink-0 items-center justify-center rounded-lg border transition-colors disabled:cursor-not-allowed disabled:opacity-50"
/** A best time that fills in the entry when pressed. */
export const pbButtonClass =
  "shrink-0 whitespace-nowrap rounded-md border border-border px-2 py-1 text-xs font-medium tabular-nums text-foreground transition-colors hover:bg-background-hover"
export const primaryButtonClass =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-primary bg-primary-bg px-3.5 py-2 text-sm font-medium text-accent transition-colors hover:bg-primary-bg-hover disabled:cursor-not-allowed disabled:opacity-50"
export const secondaryButtonClass =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3.5 py-2 text-sm font-medium text-foreground transition-colors hover:bg-background-hover disabled:cursor-not-allowed disabled:opacity-50"

export function IconAction({
  icon,
  label,
  active = false,
  danger = false,
  ...props
}: { icon: IconName; label: string; active?: boolean; danger?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-label={label}
      {...props}
      className={`relative inline-flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-background-hover disabled:cursor-not-allowed disabled:opacity-40 ${
        danger ? "text-error" : active ? "text-accent" : "text-foreground-tertiary hover:text-foreground"
      }`}
    >
      <AppIcon name={icon} className="h-4 w-4" />
      <HoverDetail label={label} />
    </button>
  )
}

/** The app's gold checkbox. Put it in a label with its text. `partial`: only some of what it stands for is on. */
export function Checkbox({
  checked,
  partial = false,
  disabled,
  onChange,
}: {
  checked: boolean
  partial?: boolean
  disabled?: boolean
  onChange: () => void
}) {
  return (
    <span className={`relative inline-flex shrink-0 ${disabled ? "opacity-50" : ""}`}>
      <input
        type="checkbox"
        checked={checked}
        ref={(input) => {
          if (input) input.indeterminate = partial
        }}
        disabled={disabled}
        onChange={onChange}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className={`flex h-[18px] w-[18px] items-center justify-center rounded-[5px] border transition-colors duration-200 peer-focus-visible:border-primary peer-focus-visible:ring-[3px] peer-focus-visible:ring-primary/34 ${
          checked || partial ? "border-primary bg-primary-bg text-accent" : "border-border bg-background text-transparent"
        }`}
      >
        {partial ? <span className="h-0.5 w-2 rounded-full bg-current" /> : <AppIcon name="check" className="h-3 w-3" strokeWidth={3} />}
      </span>
    </span>
  )
}

/** An event's number, or nothing before it has one. */
export function EventBadge({ number }: { number: number }) {
  if (!number) return null
  return (
    <span className="inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full border border-primary/30 bg-primary/10 px-0.5 text-xs font-semibold tabular-nums text-accent">
      {number}
    </span>
  )
}

export function EventTitle({ event, children }: { event: IntrasquadEventItem; children?: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center gap-2.5 px-4 py-2">
      <EventBadge number={event.number} />
      <h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{intrasquadEventName(event)}</h2>
      {children}
    </div>
  )
}

/** Nothing to show yet; `action` is what to do about it. */
export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className={`${cardClass} flex flex-col items-center gap-4 px-4 py-10 text-center text-sm text-foreground-secondary`}>
      <p>{children}</p>
      {action}
    </div>
  )
}

export function ConfirmModal({
  title,
  confirmLabel,
  pending,
  danger = false,
  onConfirm,
  onClose,
}: {
  title: string
  confirmLabel: string
  pending: boolean
  danger?: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <Modal
      open
      onClose={onClose}
      closeDisabled={pending}
      maxWidth="sm"
      title={title}
      footer={
        <ModalFooter>
          <button type="button" onClick={onClose} disabled={pending} className={`${secondaryButtonClass} flex-1`}>
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={pending}
            className={danger ? `flex-1 rounded-lg px-3.5 py-2 text-sm font-medium disabled:opacity-50 ${dangerButtonClass}` : `${primaryButtonClass} flex-1`}
          >
            {confirmLabel}
          </button>
        </ModalFooter>
      }
    />
  )
}

export { TeamPillToneFor }
