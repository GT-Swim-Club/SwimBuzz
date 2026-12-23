"use client"

import { useState, type ReactNode } from "react"
import { AppIcon } from "@/components/ui/AppIcon"
import { ModalFooter } from "@/components/ui/Modal"
import { SegmentedToggle, segmentedOptionClass } from "@/components/ui/SegmentedToggle"
import { dangerButtonClass } from "@/components/ui/pill-styles"

/**
 * Form pieces shared by the add/edit dialogs (log a swim, add a result, edit a swim, add an entry,
 * add to the team summary, add an athlete), so they all read like the meet form: one label style,
 * one 38px field height, the gold focus ring from globals.css, and gold toggles for short choices.
 */

export const fieldLabelClass = "mb-1.5 block text-xs font-medium text-foreground-secondary"

export const fieldInputClass =
  "h-[38px] w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none transition-[border-color,box-shadow] placeholder:text-foreground-tertiary disabled:cursor-not-allowed disabled:opacity-50"

/** A field's label (with a star when required), the control, and an optional hint under it. */
export function Field({
  label,
  htmlFor,
  required = false,
  hint,
  className = "",
  children,
}: {
  label: ReactNode
  htmlFor?: string
  required?: boolean
  hint?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={htmlFor} className={fieldLabelClass}>
        {label}
        {required ? <span className="ml-0.5 text-error">*</span> : null}
      </label>
      {children}
      {hint ? <p className="mt-1.5 text-xs text-foreground-tertiary">{hint}</p> : null}
    </div>
  )
}

/** Fields side by side (two columns unless `columns` says otherwise). */
export function FieldRow({ children, className = "grid-cols-2" }: { children: ReactNode; className?: string }) {
  return <div className={`grid gap-3 ${className}`}>{children}</div>
}

/** A native select drawn like the other fields, with the app's chevron. */
export function SelectField({
  id,
  value,
  onChange,
  options,
  ariaLabel,
  placeholder,
  disabled,
}: {
  id?: string
  value: string
  onChange: (value: string) => void
  options: readonly (string | { value: string; label: string })[]
  ariaLabel?: string
  /** A disabled first row shown while nothing is picked. */
  placeholder?: string
  disabled?: boolean
}) {
  return (
    <div className="relative">
      <select
        id={id}
        aria-label={ariaLabel}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className={`${fieldInputClass} cursor-pointer appearance-none pr-9 ${value || !placeholder ? "" : "text-foreground-tertiary"}`}
      >
        {placeholder ? (
          <option value="" disabled>
            {placeholder}
          </option>
        ) : null}
        {options.map((o) => {
          const option = typeof o === "string" ? { value: o, label: o } : o
          return (
            <option key={option.value} value={option.value} className="text-foreground">
              {option.label}
            </option>
          )
        })}
      </select>
      <AppIcon
        name="chevronDown"
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground-tertiary"
      />
    </div>
  )
}

/** A swim time (or seed) box: monospaced, tabular figures, the number pad on phones. */
export function TimeInput({
  id,
  value,
  onChange,
  placeholder = "1:02.34",
  ariaLabel,
  required,
  allowNT = false,
  className = "",
}: {
  id?: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  ariaLabel?: string
  /** A seed, where "NT" can be typed: phones get the full keyboard instead of the number pad. */
  allowNT?: boolean
  required?: boolean
  className?: string
}) {
  return (
    <input
      id={id}
      type="text"
      inputMode={allowNT ? "text" : "decimal"}
      autoCapitalize={allowNT ? "characters" : undefined}
      autoComplete="off"
      aria-label={ariaLabel}
      required={required}
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`${fieldInputClass} font-mono tabular-nums ${className}`}
    />
  )
}

/**
 * A short fixed choice (gender, individual/relay) as a gold segmented toggle the
 * height of the other fields, in place of a dropdown.
 */
export function ChoiceToggle<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
}: {
  value: T
  onChange: (value: T) => void
  options: readonly { value: T; label: string }[]
  ariaLabel: string
}) {
  // -1 (nothing chosen yet, e.g. a new athlete's gender) shows no pill.
  const index = options.findIndex((o) => o.value === value)
  return (
    <div role="radiogroup" aria-label={ariaLabel}>
      <SegmentedToggle selectedIndex={index} fullWidth className="rounded-lg border border-border bg-background">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            onClick={() => onChange(o.value)}
            // 9px a side keeps the toggle at the fields' 38px (its track adds 2px a side and a border).
            className={`${segmentedOptionClass} !px-2 !py-[9px] whitespace-nowrap`}
          >
            {o.label}
          </button>
        ))}
      </SegmentedToggle>
    </div>
  )
}

export const COURSE_CHOICES = [
  { value: "SCY", label: "SCY" },
  { value: "LCM", label: "LCM" },
  { value: "SCM", label: "SCM" },
] as const

export type RoundChoice = "" | "P" | "F"

export const ROUND_CHOICES: readonly { value: RoundChoice; label: string }[] = [
  { value: "", label: "Timed final" },
  { value: "P", label: "Prelims" },
  { value: "F", label: "Finals" },
]

/** An entry's event, round and seed time in one row; on phones the event sits above the other two. */
export const entryRowClass = "grid-cols-2 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1.15fr)_minmax(0,0.85fr)]"
export const entryRowEventClass = "col-span-2 sm:col-span-1"

export const RELAY_GENDER_CHOICES = [
  { value: "F", label: "Women" },
  { value: "M", label: "Men" },
  { value: "X", label: "Mixed" },
] as const

export function FormError({ children }: { children: ReactNode }) {
  if (!children) return null
  return (
    <p role="alert" className="rounded-lg border border-error-border bg-error-bg px-3 py-2 text-sm text-error">
      {children}
    </p>
  )
}

const secondaryButtonClass =
  "flex-1 rounded-lg border border-border bg-background px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-background-hover disabled:opacity-50"
const primaryButtonClass =
  "flex-1 rounded-lg border border-primary bg-primary-bg px-4 py-2.5 text-sm font-medium text-accent transition-colors hover:bg-primary-bg-hover disabled:cursor-not-allowed disabled:opacity-50"
const footerDangerButtonClass = `rounded-lg px-4 py-2.5 text-sm font-medium ${dangerButtonClass} disabled:opacity-50`

/**
 * The dialog footer: Cancel and the gold submit button, with an optional Delete on the left that
 * asks inline ("Delete this swim?") before it deletes, instead of the browser's confirm().
 */
export function DialogActions({
  onCancel,
  submitLabel,
  pendingLabel = "Saving…",
  pending,
  submitDisabled = false,
  onDelete,
  deletePrompt = "Delete this?",
}: {
  onCancel: () => void
  submitLabel: string
  pendingLabel?: string
  pending: boolean
  submitDisabled?: boolean
  onDelete?: () => void
  deletePrompt?: string
}) {
  const [confirming, setConfirming] = useState(false)

  if (onDelete && confirming) {
    return (
      <ModalFooter className="items-center">
        <p className="mr-auto basis-full text-sm font-medium text-foreground sm:basis-auto">{deletePrompt}</p>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          disabled={pending}
          className={`${secondaryButtonClass} sm:flex-none`}
        >
          Keep
        </button>
        <button
          type="button"
          onClick={onDelete}
          disabled={pending}
          className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-medium ${dangerButtonClass} disabled:opacity-50 sm:flex-none`}
        >
          {pending ? "Deleting…" : "Delete"}
        </button>
      </ModalFooter>
    )
  }

  return (
    <ModalFooter>
      {onDelete ? (
        <button type="button" onClick={() => setConfirming(true)} disabled={pending} className={footerDangerButtonClass}>
          Delete
        </button>
      ) : null}
      <button type="button" onClick={onCancel} disabled={pending} className={secondaryButtonClass}>
        Cancel
      </button>
      <button type="submit" disabled={pending || submitDisabled} className={primaryButtonClass}>
        {pending ? pendingLabel : submitLabel}
      </button>
    </ModalFooter>
  )
}
