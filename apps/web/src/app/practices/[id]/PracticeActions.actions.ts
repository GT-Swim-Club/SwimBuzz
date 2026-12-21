"use server"

import { removePractice } from "@/lib/recovery/recovery"
import { revalidatePath } from "next/cache"
import { notifyPracticePublished } from "@/lib/notifications/notifications"
import { runAfterResponse } from "@/lib/notifications/after-response"
import { prisma } from "@/lib/prisma"
import { buildPracticeData, PracticeInputError, practiceSetSelect } from "@/lib/practice/practice-input"
import {
  PracticeEditLockError,
  assertCanMutatePractice,
  type PracticeEditLockInfo } from "@/lib/practice/practice-edit-lock"
import { uniquePracticeSlug } from "@/lib/slug"
import { PRIVATE_PRACTICES_ENABLED, zonedDayKey, zonedTimeToUtc, utcToZonedParts, isStaffRole } from "@swimbuzz/shared"
import { getSession } from "@/lib/auth/session"
import { findUnmanagedPracticeTags } from "@/lib/practice/practice-tag-catalog"
import {
  PracticeVisibilityError,
  assertPrivatePracticeQuota,
  canViewPractice,
  loadPracticeAccess,
  practiceAccessError,
  practiceViewer } from "@/lib/practice/practice-access"
import type { PracticeFormState } from "../PracticeEditor"

export type PracticeMutationResult =
  | { ok: true }
  | { ok: false; error: string; lock?: PracticeEditLockInfo }

/** Same logic as PATCH /api/practices/[id] — kept in sync manually since the
 * route can't be refactored without risking the mobile-facing contract. */
export async function setPracticePublished(
  practiceId: string,
  form: PracticeFormState,
  published: boolean
): Promise<PracticeMutationResult> {
  const session = await getSession()
  if (!session || !isStaffRole(session.user.role)) {
    throw new Error("Forbidden")
  }

  try {
    await assertCanMutatePractice(practiceId, session.user.id, null)
  } catch (err) {
    if (err instanceof PracticeEditLockError) {
      return { ok: false, error: err.message, lock: err.lock }
    }
    throw err
  }

  const existing = await prisma.practice.findUnique({
    where: { id: practiceId },
    include: { sets: { select: { id: true } } }})
  if (!existing) return { ok: false, error: "Not found" }
  if (existing.visibility !== "TEAM") {
    return { ok: false, error: "Private practices can't be published" }
  }

  try {
    const data = buildPracticeData({ ...form, published }, { requireSets: true })
    const unmanagedTags = await findUnmanagedPracticeTags(data.tags)
    if (unmanagedTags.length) {
      return {
        ok: false,
        error: "Use tags managed from the Practices page: " + unmanagedTags.join(", ")}
    }
    const existingIds = new Set(existing.sets.map((s) => s.id))
    const keepIds = new Set(
      data.sets.map((s) => s.id).filter((sid): sid is string => !!sid && existingIds.has(sid))
    )

    const existingDayKey = existing.startsAt
      ? zonedDayKey(existing.startsAt, existing.timeZone)
      : null
    const dateChanged = existingDayKey !== zonedDayKey(data.startsAt, data.timeZone)

    const practice = await prisma.$transaction(async (tx) => {
      await tx.practiceSet.deleteMany({
        where: { practiceId, id: { notIn: [...keepIds] } }})

      for (const s of data.sets) {
        if (s.id && keepIds.has(s.id)) {
          await tx.practiceSet.update({
            where: { id: s.id },
            data: {
              order: s.order,
              startsNewRow: s.startsNewRow,
              title: s.title,
              content: s.content,
              distance: s.distance }})
        } else {
          await tx.practiceSet.create({
            data: {
              practiceId,
              order: s.order,
              startsNewRow: s.startsNewRow,
              title: s.title,
              content: s.content,
              distance: s.distance }})
        }
      }

      return tx.practice.update({
        where: { id: practiceId },
        data: {
          title: data.title,
          startsAt: data.startsAt,
          endsAt: data.endsAt,
          timeZone: data.timeZone,
          location: data.location,
          course: data.course,
          focus: data.focus,
          tags: data.tags,
          published: data.published,
          ...(dateChanged
            ? { slug: await uniquePracticeSlug(data.startsAt, data.timeZone, practiceId) }
            : {}),
        },
        include: { sets: { orderBy: { order: "asc" }, select: practiceSetSelect } },
      })
    })

    if (!existing.published && practice.published) {
      runAfterResponse("practice published notification", () =>
        notifyPracticePublished({
        practiceId: practice.id,
        title: practice.title,
        startsAt: practice.startsAt,
        timeZone: practice.timeZone,
        focus: practice.focus,
        excludeUserId: session.user.id})
      )
    }

    revalidatePath("/practices/[id]", "page")
    revalidatePath("/practices", "page")
    return { ok: true }
  } catch (err) {
    if (err instanceof PracticeInputError) return { ok: false, error: err.message }
    throw err
  }
}

export type PracticeDuplicateResult =
  | { ok: true; id: string; slug: string | null }
  | { ok: false; error: string }

/** Creates a copy of a practice with today's date/time (same time-of-day and duration as
 * the original) as an unpublished draft, so it doesn't fire a publish notification.
 * Staff copying a team practice get a team draft unless `asPrivate`; everything else becomes
 * the caller's private practice ("Save a copy"). */
export async function duplicatePractice(
  practiceId: string,
  opts: { asPrivate?: boolean } = {}
): Promise<PracticeDuplicateResult> {
  const session = await getSession()
  if (!session) throw new Error("Forbidden")
  const viewer = practiceViewer(session)

  const existing = await prisma.practice.findUnique({
    where: { id: practiceId },
    include: { sets: { orderBy: { order: "asc" }, select: practiceSetSelect } },
  })
  if (!existing || !canViewPractice(existing, viewer)) return { ok: false, error: "Not found" }
  if (!PRIVATE_PRACTICES_ENABLED && !viewer.isStaff) return { ok: false, error: "Only coaches can copy practices." }
  const isPrivate = PRIVATE_PRACTICES_ENABLED
    ? opts.asPrivate === true || !(viewer.isStaff && existing.visibility === "TEAM")
    : false

  const timeZone = existing.timeZone
  const startParts = utcToZonedParts(existing.startsAt, timeZone)
  const clock =
    String(startParts.hour).padStart(2, "0") + ":" + String(startParts.minute).padStart(2, "0")
  const startsAt = zonedTimeToUtc(zonedDayKey(new Date(), timeZone), clock, timeZone)
  const endsAt = new Date(
    startsAt.getTime() + (existing.endsAt.getTime() - existing.startsAt.getTime())
  )

  const slug = isPrivate ? null : await uniquePracticeSlug(startsAt, timeZone)
  let practice: { id: string; slug: string | null }
  try {
    practice = await prisma.$transaction(async (tx) => {
      if (isPrivate) await assertPrivatePracticeQuota(tx, session.user.id)
      return tx.practice.create({
        data: {
          slug,
          title: existing.title,
          startsAt,
          endsAt,
          timeZone,
          location: existing.location,
          course: existing.course,
          focus: existing.focus,
          tags: existing.tags,
          published: false,
          visibility: isPrivate ? "PRIVATE" : "TEAM",
          ownerId: isPrivate ? session.user.id : null,
          createdById: session.user.id,
          sets: {
            create: existing.sets.map((s) => ({
              order: s.order,
              startsNewRow: s.startsNewRow,
              title: s.title,
              content: s.content,
              distance: s.distance})),
          },
        },
        select: { id: true, slug: true },
      })
    })
  } catch (err) {
    if (err instanceof PracticeVisibilityError) return { ok: false, error: err.message }
    throw err
  }

  revalidatePath("/practices", "page")
  return { ok: true, id: practice.id, slug: practice.slug }
}

/** Same logic as DELETE /api/practices/[id]. */
export async function deletePractice(practiceId: string): Promise<PracticeMutationResult> {
  const session = await getSession()
  if (!session) throw new Error("Forbidden")

  const existing = await loadPracticeAccess(practiceId)
  const denied = practiceAccessError(existing, practiceViewer(session), "edit")
  if (denied) return { ok: false, error: denied.error }

  try {
    await assertCanMutatePractice(practiceId, session.user.id, null)
  } catch (err) {
    if (err instanceof PracticeEditLockError) {
      return { ok: false, error: err.message, lock: err.lock }
    }
    throw err
  }

  await removePractice(practiceId, existing!)
  revalidatePath("/practices", "page")
  return { ok: true }
}
