import type { Session } from "next-auth"
import { PRIVATE_PRACTICES_ENABLED, zonedDayKey, zonedTimeToUtc, utcToZonedParts } from "@swimbuzz/shared"
import { prisma } from "@/lib/prisma"
import { practiceSetSelect } from "@/lib/practice/practice-input"
import { uniquePracticeSlug } from "@/lib/slug"
import {
  PracticeVisibilityError,
  assertPrivatePracticeQuota,
  canViewPractice,
  practiceViewer,
} from "@/lib/practice/practice-access"

export type PracticeDuplicateResult =
  | { ok: true; id: string; slug: string | null }
  | { ok: false; error: string }

/** Creates a copy of a practice with today's date/time (same time-of-day and duration as
 * the original) as an unpublished draft, so it doesn't fire a publish notification.
 * Staff copying a team practice get a team draft unless `asPrivate`; everything else becomes
 * the caller's private practice ("Save a copy"). Shared by the web server action and
 * POST /api/practices/[id]/duplicate (mobile). */
export async function duplicatePracticeFor(
  session: Session,
  practiceId: string,
  opts: { asPrivate?: boolean } = {}
): Promise<PracticeDuplicateResult> {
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

  return { ok: true, id: practice.id, slug: practice.slug }
}
