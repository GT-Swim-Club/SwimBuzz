"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import Modal, { ModalFooter } from "@/components/ui/Modal"
import { DialogActions, Field, FieldRow, fieldInputClass, FormError, SelectField } from "@/components/ui/FormFields"
import ActionIcon from "@/components/ui/ActionIcon"
import { AppIcon } from "@/components/ui/AppIcon"
import HoverDetail from "@/components/ui/HoverDetail"
import { ICON_BUTTON, ICON_BUTTON_DANGER, SwimCloudProfileLinks } from "./AthleteIconButton"
import SwimCloudIdsInput, { useSwimCloudIdsField } from "@/components/athlete/SwimCloudIdsInput"
import { updateAthlete, deleteAthlete, removeAthleteFromSeasons } from "./athlete.actions"
import { athletePath } from "@/lib/slug"
import { buildFullPath, carryBackTarget } from "@/lib/navigation-history"
import { CCS_ID_ERROR, CCS_ID_LENGTH, athleteSeasonInView, currentSeason, formatSeasonLabel, isCcsId } from "@swimbuzz/shared"
import { dangerButtonClass } from "@/components/ui/pill-styles"

type AthleteActionsProps = {
  athleteId: string
  firstName: string
  lastName: string
  email: string
  swimCloudIds: number[]
  preferredName: string | null
  gender: "M" | "F"
  gtid: string | null
  /** College Club Swimming ID. */
  ccsId: string | null
  /** "YYYY-MM-DD", the Eastern calendar day it's stored on. */
  dob: string | null
  /** Seasons whose rosters they're on. With more than one, delete first offers taking them off seasons. */
  seasons: string[]
  /** Academic year per season they're on. */
  yearBySeason: Record<string, string>
}

const GTID_LENGTH = 9
const GTID_ERROR = "GTID must be 9 digits starting with 90"

const GENDER_CHOICES = [
  { value: "F", label: "Women" },
  { value: "M", label: "Men" },
] as const

export default function AthleteActions({
  athleteId,
  firstName,
  lastName,
  email,
  swimCloudIds,
  preferredName,
  gender,
  gtid,
  ccsId,
  dob,
  seasons,
  yearBySeason,
}: AthleteActionsProps) {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  /** "seasons": pick seasons to take them off; "permanent": confirm deleting them entirely. */
  const [deleteStep, setDeleteStep] = useState<"seasons" | "permanent" | null>(null)
  const [removing, setRemoving] = useState<Set<string>>(new Set())
  const [isPending, startTransition] = useTransition()
  const loading = isPending
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState({
    firstName,
    lastName,
    email,
    preferredName: preferredName ?? "",
    gender,
    gtid: gtid ?? "",
    ccsId: ccsId ?? "",
    dob: dob ?? "",
  })
  const [years, setYears] = useState<Record<string, string>>(yearBySeason)
  /** "More" at the bottom of the form: fields rarely needed. Always starts folded. */
  const [moreOpen, setMoreOpen] = useState(false)
  const swimCloud = useSwimCloudIdsField(swimCloudIds)

  function openEdit() {
    setForm({
      firstName,
      lastName,
      email,
      preferredName: preferredName ?? "",
      gender,
      gtid: gtid ?? "",
      ccsId: ccsId ?? "",
      dob: dob ?? "",
    })
    swimCloud.reset(swimCloudIds)
    setYears(yearBySeason)
    setMoreOpen(false)
    setError(null)
    setEditing(true)
  }

  const gtidOk = form.gtid === "" || /^90\d{7}$/.test(form.gtid)
  const ccsIdOk = form.ccsId === "" || isCcsId(form.ccsId)

  function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (!swimCloud.valid || !gtidOk || !ccsIdOk) return
    setError(null)
    startTransition(async () => {
      try {
        const updated = await updateAthlete(athleteId, {
          firstName: form.firstName,
          lastName: form.lastName,
          email: form.email,
          swimCloudIds: swimCloud.allIds,
          preferredName: form.preferredName,
          gender: form.gender,
          gtid: form.gtid === "" ? null : form.gtid,
          ccsId: form.ccsId === "" ? null : form.ccsId,
          dob: form.dob === "" ? null : form.dob,
          yearBySeason: Object.fromEntries(seasons.map((season) => [season, years[season]?.trim() || null])),
        })
        setEditing(false)
        // A name change produces a new slug. router.replace swaps the current history entry (so
        // Back still returns to the previous page) and soft-navigates, fetching fresh data.
        if (updated.slug && athletePath(updated.slug) !== window.location.pathname) {
          const search = window.location.search.replace(/^\?/, "")
          const nextPath = buildFullPath(athletePath(updated.slug), search)
          carryBackTarget(buildFullPath(window.location.pathname, search), nextPath)
          router.replace(nextPath)
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to save changes")
      }
    })
  }

  const multiSeason = seasons.length > 1
  // "2025-2026" labels sort chronologically as strings; newest first.
  const seasonsDesc = [...seasons].sort().reverse()
  const mainSeason = athleteSeasonInView(seasons)
  const otherSeasons = seasonsDesc.filter((season) => season !== mainSeason)
  // One or two fields share the full row; four pair up rather than leaving one alone.
  const otherSeasonsGridClass =
    otherSeasons.length === 1
      ? "grid-cols-1"
      : otherSeasons.length === 2 || otherSeasons.length === 4
        ? "grid-cols-2"
        : "grid-cols-2 sm:grid-cols-3"
  const removingAll = removing.size === seasons.length

  function openDelete() {
    setError(null)
    setRemoving(new Set())
    setDeleteStep(multiSeason ? "seasons" : "permanent")
  }

  function toggleRemoving(season: string) {
    setRemoving((prev) => {
      const next = new Set(prev)
      if (next.has(season)) next.delete(season)
      else next.add(season)
      return next
    })
  }

  function handleRemoveSeasons() {
    if (removing.size === 0 || removingAll) return
    setError(null)
    startTransition(async () => {
      try {
        await removeAthleteFromSeasons(athleteId, [...removing])
        setDeleteStep(null)
        router.refresh()
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to remove from season")
      }
    })
  }

  function handleDelete() {
    setError(null)
    startTransition(async () => {
      try {
        await deleteAthlete(athleteId)
        router.push("/athletes")
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to delete athlete")
      }
    })
  }

  const yearField = (season: string, label: string) => (
    <Field key={season} label={label} htmlFor={`edit-year-${season}`}>
      <input
        id={`edit-year-${season}`}
        type="text"
        autoComplete="off"
        maxLength={40}
        placeholder="2, SO, Masters"
        value={years[season] ?? ""}
        onChange={(e) => setYears((y) => ({ ...y, [season]: e.target.value }))}
        className={fieldInputClass}
      />
    </Field>
  )

  return (
    <>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <SwimCloudProfileLinks swimCloudIds={swimCloudIds} />
        <button
          type="button"
          onClick={openEdit}
          aria-label="Edit athlete"
          className={`${ICON_BUTTON} h-9 w-9`}
        >
          <ActionIcon kind="edit" className="h-5 w-5" />
          <HoverDetail label="Edit athlete" />
        </button>
        <button
          type="button"
          onClick={openDelete}
          aria-label={multiSeason ? "Remove athlete" : "Delete athlete"}
          className={`${ICON_BUTTON_DANGER} h-9 w-9`}
        >
          <ActionIcon kind="delete" className="h-5 w-5" />
          <HoverDetail label={multiSeason ? "Remove athlete" : "Delete athlete"} />
        </button>
      </div>

      <Modal
        open={editing}
        onClose={() => setEditing(false)}
        closeDisabled={loading}
        title="Edit athlete"
        maxWidth="md"
        onSubmit={handleSave}
        footer={
          <DialogActions
            onCancel={() => setEditing(false)}
            pending={loading}
            submitLabel="Save changes"
            submitDisabled={!swimCloud.valid || !gtidOk || !ccsIdOk}
          />
        }
      >
        <FieldRow className="grid-cols-2 sm:grid-cols-3">
          <Field label="First name" htmlFor="edit-first-name" required>
            <input
              id="edit-first-name"
              required
              autoComplete="off"
              value={form.firstName}
              onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))}
              className={fieldInputClass}
            />
          </Field>
          <Field label="Last name" htmlFor="edit-last-name" required>
            <input
              id="edit-last-name"
              required
              autoComplete="off"
              value={form.lastName}
              onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))}
              className={fieldInputClass}
            />
          </Field>
          <Field label="Preferred name" htmlFor="edit-preferred-name" className="col-span-2 sm:col-span-1">
            <input
              id="edit-preferred-name"
              autoComplete="off"
              placeholder="Optional"
              value={form.preferredName}
              onChange={(e) => setForm((f) => ({ ...f, preferredName: e.target.value }))}
              className={fieldInputClass}
            />
          </Field>
        </FieldRow>

        <FieldRow className={mainSeason ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2"}>
          <Field
            label="Gender"
            htmlFor="edit-gender"
            required
            className={mainSeason ? "col-span-2 sm:col-span-1" : ""}
          >
            <SelectField
              id="edit-gender"
              value={form.gender}
              onChange={(gender) => setForm((f) => ({ ...f, gender: gender as "M" | "F" }))}
              options={GENDER_CHOICES}
            />
          </Field>
          <Field label="Date of birth" htmlFor="edit-dob">
            <input
              id="edit-dob"
              type="date"
              value={form.dob}
              onChange={(e) => setForm((f) => ({ ...f, dob: e.target.value }))}
              className={fieldInputClass}
            />
          </Field>
          {mainSeason
            ? yearField(mainSeason, mainSeason === currentSeason() ? "Year" : `Year in ${formatSeasonLabel(mainSeason)}`)
            : null}
        </FieldRow>

        <Field label="Email" htmlFor="edit-email">
          <input
            id="edit-email"
            type="email"
            autoComplete="off"
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            className={fieldInputClass}
          />
        </Field>

        <FieldRow>
          <Field label="GTID" htmlFor="edit-gtid" hint={gtidOk ? null : <span id="edit-gtid-hint" className="text-warning-text">{GTID_ERROR}</span>}>
            <input
              id="edit-gtid"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={GTID_LENGTH}
              placeholder="903123456"
              value={form.gtid}
              onChange={(e) =>
                setForm((f) => ({ ...f, gtid: e.target.value.replace(/\D/g, "").slice(0, GTID_LENGTH) }))
              }
              className={`${fieldInputClass} tabular-nums`}
              aria-invalid={!gtidOk}
              aria-describedby={!gtidOk ? "edit-gtid-hint" : undefined}
            />
          </Field>
          <Field label="CCS ID" htmlFor="edit-ccs-id" hint={ccsIdOk ? null : <span id="edit-ccs-id-hint" className="text-warning-text">{CCS_ID_ERROR}</span>}>
            <input
              id="edit-ccs-id"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={CCS_ID_LENGTH}
              placeholder="01234"
              value={form.ccsId}
              onChange={(e) =>
                setForm((f) => ({ ...f, ccsId: e.target.value.replace(/\D/g, "").slice(0, CCS_ID_LENGTH) }))
              }
              className={`${fieldInputClass} tabular-nums`}
              aria-invalid={!ccsIdOk}
              aria-describedby={!ccsIdOk ? "edit-ccs-id-hint" : undefined}
            />
          </Field>
        </FieldRow>

        <Field label="SwimCloud ID or URL" htmlFor="edit-swimcloud-ids">
          <SwimCloudIdsInput field={swimCloud} id="edit-swimcloud-ids" />
        </Field>

        {otherSeasons.length > 0 ? (
          <div className="flex flex-col gap-3.5">
            <button
              type="button"
              onClick={() => setMoreOpen((open) => !open)}
              aria-expanded={moreOpen}
              className="flex items-center gap-1.5 self-start rounded text-sm font-medium text-foreground-secondary transition-colors hover:text-primary"
            >
              More
              <AppIcon
                name="chevronDown"
                className={`h-4 w-4 transition-transform duration-200 ${moreOpen ? "rotate-180" : ""}`}
              />
            </button>
            {moreOpen ? (
              <FieldRow className={otherSeasonsGridClass}>
                {otherSeasons.map((season) => yearField(season, `Year in ${formatSeasonLabel(season)}`))}
              </FieldRow>
            ) : null}
          </div>
        ) : null}

        <FormError>{error}</FormError>
      </Modal>

      <Modal
        open={deleteStep === "seasons"}
        onClose={() => setDeleteStep(null)}
        closeDisabled={loading}
        title="Remove from season"
        description={
          <>
            Take <span className="font-medium">{firstName} {lastName}</span>{" "}
            off these seasons&apos; rosters. Their swims and team history stay.
          </>
        }
        maxWidth="sm"
        footer={
          <ModalFooter>
            <button
              type="button"
              onClick={() => setDeleteStep(null)}
              disabled={loading}
              className="flex-1 rounded-lg border border-border-secondary px-4 py-2.5 text-sm font-medium hover:bg-fill-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleRemoveSeasons}
              disabled={loading || removing.size === 0 || removingAll}
              className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-medium ${dangerButtonClass} disabled:opacity-50`}
            >
              {loading ? "Removing…" : "Remove"}
            </button>
          </ModalFooter>
        }
      >
        <ul className="overflow-hidden rounded-lg border border-border">
          {seasonsDesc.map((season) => {
            const checked = removing.has(season)
            return (
              <li key={season} className="border-b border-border last:border-b-0">
                <label
                  className={`group flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors duration-200 ${
                    checked ? "bg-primary/5" : "hover:bg-background-hover"
                  }`}
                >
                  <span className="relative flex h-[18px] w-[18px] shrink-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleRemoving(season)}
                      disabled={loading}
                      className="peer sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className={`flex h-[18px] w-[18px] items-center justify-center rounded-[5px] border transition-colors duration-200 peer-focus-visible:border-primary peer-focus-visible:ring-[3px] peer-focus-visible:ring-primary/34 ${
                        checked
                          ? "border-primary bg-primary-bg text-accent"
                          : "border-border bg-background text-transparent group-hover:border-primary"
                      }`}
                    >
                      <ActionIcon kind="check" className="!h-3 !w-3" />
                    </span>
                  </span>
                  <span className="text-sm font-medium text-foreground">{formatSeasonLabel(season)}</span>
                </label>
              </li>
            )
          })}
        </ul>
        {removingAll && (
          <p className="text-xs text-warning-text">
            An athlete has to stay on at least one season. To remove them entirely, delete them permanently.
          </p>
        )}
        <button
          type="button"
          onClick={() => {
            setError(null)
            setDeleteStep("permanent")
          }}
          disabled={loading}
          className="block text-sm font-medium text-error hover:underline disabled:opacity-50"
        >
          Delete permanently…
        </button>
        {error && <p className="text-sm text-error">{error}</p>}
      </Modal>

      <Modal
        open={deleteStep === "permanent"}
        onClose={() => setDeleteStep(null)}
        closeDisabled={loading}
        title="Delete athlete"
        description={
          <>
            Permanently delete <span className="font-medium">{firstName} {lastName}</span> and all
            of their swim records{multiSeason ? " from every season" : ""}? This cannot be undone.
          </>
        }
        maxWidth="sm"
        footer={
          <ModalFooter>
            <button
              type="button"
              onClick={() => (multiSeason ? setDeleteStep("seasons") : setDeleteStep(null))}
              disabled={loading}
              className="flex-1 rounded-lg border border-border-secondary px-4 py-2.5 text-sm font-medium hover:bg-fill-secondary"
            >
              {multiSeason ? "Back" : "Cancel"}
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
        {error && <p className="text-sm text-error">{error}</p>}
      </Modal>
    </>
  )
}
