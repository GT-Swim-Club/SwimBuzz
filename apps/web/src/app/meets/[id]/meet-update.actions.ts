"use server"

import { softDeleteMeet } from "@/lib/recovery/recovery"
import { syncTeamRecordsSafely } from "@/lib/records/record-sync"
import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { buildMeetData, MeetInputError, toPrismaMeetWriteData } from "@/lib/meet/meet-input"
import {
  deleteAddedMeetFiles,
  deleteRemovedMeetFiles,
  deleteStoredMeetFile,
  nameMeetImages,
  type MeetStoredFiles,
} from "@/lib/meet/meet-storage"
import { resolveEventOrderForPacket } from "@/lib/meet/meet-packet-parse"
import { attachSheetSummaries } from "@/lib/meet/meet-sheet-resolve"
import { normalizeNameMappings, normalizeRejectedNames } from "@/lib/athlete/athlete-match"
import { MeetImportValidationError } from "@/lib/meet/meet-import-validate"
import {
  detectMeetResourceDrops,
  notifyMeetRosterOfInfoDrops } from "@/lib/meet/meet-roster-notify"
import { LOCAL_SCRAPER_HINT } from "@/lib/scraper/scraper"
import { uniqueMeetSlug } from "@/lib/slug"
import { getSession } from "@/lib/auth/session"
import { isStaffRole } from "@swimbuzz/shared"
import { applyMeetNationals, assertNationalsAvailable } from "@/lib/qualifiers/nationals-meet"
import { applyMeetIntrasquad, assertIntrasquadChange } from "@/lib/intrasquad/settings"
import { IntrasquadError } from "@swimbuzz/shared/intrasquad"

/** Shared with PATCH/DELETE /api/meets/[id] (also called by mobile) — same
 * logic, kept in sync manually since the route can't be refactored without
 * risking the mobile-facing contract. Used by every meet-editing form
 * (MeetActions, EditMeetButton, AddTravelInfoButton, ManagePhotosButton,
 * ImportMeetResourcesButton) so the PATCH body-building logic lives once. */

export type UpdateMeetResult =
  | {
      ok: true
      meet: Awaited<ReturnType<typeof prisma.meet.update>>
      nameConfirmations?: unknown
      rosterForPairing?: unknown
      cachedSheetParses?: unknown
      packetWarning?: string | null
    }
  | { ok: false; error: string; rejected?: boolean }

export async function updateMeet(
  meetId: string,
  body: Record<string, unknown>
): Promise<UpdateMeetResult> {
  const session = await getSession()
  if (!session || !isStaffRole(session.user.role)) {
    return { ok: false, error: "Forbidden" }
  }

  const existing = await prisma.meet.findUnique({ where: { id: meetId } })
  if (!existing) return { ok: false, error: "Not found" }

  const nameMappings = normalizeNameMappings(body.nameMappings)
  const rejectedNames = normalizeRejectedNames(body.rejectedNames)
  const cachedSheetParses =
    (body.cachedSheetParses as Record<string, unknown> | null) ?? null

  let data: Record<string, unknown> | null = null
  try {
    data = buildMeetData(body, {
      existing: {
        startsAt: existing.startsAt,
        endsAt: existing.endsAt,
        timeZone: existing.timeZone,
        hasStartTime: existing.hasStartTime,
      },
    })
    const nationals = typeof body.nationals === "boolean" ? body.nationals : null
    if (Object.keys(data).length === 0 && nationals == null) {
      return { ok: false, error: "No valid fields to update" }
    }
    await assertIntrasquadChange(meetId, body)
    if (nationals) await assertNationalsAvailable((data.season as string | undefined) ?? existing.season, meetId)

    let packetParsed = false
    let packetWarning: string | null = null
    if ("packetUrl" in data) {
      const nextPacket = (data.packetUrl as string | null) ?? null
      if (nextPacket !== existing.packetUrl) {
        if (!nextPacket) {
          data.eventOrder = null
        } else {
          try {
            data.eventOrder = await resolveEventOrderForPacket(session.user.id, nextPacket)
            packetParsed = true
          } catch (err) {
            console.error("Meet packet parse failed:", err)
            data.eventOrder = null
            packetWarning = err instanceof Error ? err.message : "Meet packet could not be parsed"
          }
        }
      }
    }

    const {
      nameConfirmations,
      rosterForPairing,
      cachedSheetParses: nextCachedSheetParses,
      sheetDrops,
    } = await attachSheetSummaries(session.user.id, existing, data, {
      nameMappings,
      rejectedNames,
      cachedSheetParses,
    })

    // The slug is the name plus the start year, so a rename or a new date can change it.
    if ((typeof data.name === "string" && data.name !== existing.name) || "startsAt" in data) {
      const slug = await uniqueMeetSlug(typeof data.name === "string" ? data.name : existing.name, {
        startsAt: (data.startsAt as Date | undefined) ?? existing.startsAt,
        timeZone: (data.timeZone as string | undefined) ?? existing.timeZone,
        excludeId: meetId,
      })
      if (slug !== existing.slug) data.slug = slug
    }

    const resourceDrops = detectMeetResourceDrops(existing, data, { packetParsed })

    const images = await nameMeetImages(data, existing)
    const meet = await prisma.meet
      .update({
        where: { id: meetId },
        data: toPrismaMeetWriteData(data),
      })
      .catch(async (err) => {
        await images.rollback()
        throw err
      })
    await images.commit()
    await deleteRemovedMeetFiles(existing as MeetStoredFiles, data)
    if (nationals != null) {
      await applyMeetNationals(meet.id, meet.season, nationals)
      revalidatePath("/nationals-qualifiers", "page")
    }
    await applyMeetIntrasquad(meet.id, body)
    // Records show the meet's name, only count SCY meets, and count only 25s from unofficial ones.
    if (
      meet.name !== existing.name ||
      meet.course !== existing.course ||
      meet.unofficial !== existing.unofficial
    ) {
      await syncTeamRecordsSafely()
    }

    notifyMeetRosterOfInfoDrops({
      meetId: meet.id,
      meetName: meet.name,
      drops: [...sheetDrops, ...resourceDrops]})

    revalidatePath("/meets/[id]", "page")
    revalidatePath("/meets", "page")

    return {
      ok: true,
      meet,
      nameConfirmations,
      rosterForPairing,
      cachedSheetParses: nextCachedSheetParses,
      packetWarning,
    }
  } catch (err) {
    if (err instanceof MeetInputError || err instanceof IntrasquadError) {
      return { ok: false, error: err.message }
    }
    if (err instanceof MeetImportValidationError) {
      if (data) {
        await deleteAddedMeetFiles(existing as MeetStoredFiles, data).catch((deleteErr) => {
          console.error("Failed to delete rejected meet uploads:", deleteErr)
        })
      }
      return { ok: false, error: err.message, rejected: true }
    }
    const message = err instanceof Error ? err.message : "Failed to save meet"
    if (message === "LOCAL_BRIDGE_NOT_CONNECTED") {
      return { ok: false, error: LOCAL_SCRAPER_HINT }
    }
    return { ok: false, error: message }
  }
}

export async function deleteMeetEntirely(
  meetId: string,
  options: { deleteMeet: boolean; deleteSwims: boolean }
) {
  const session = await getSession()
  if (!session || !isStaffRole(session.user.role)) {
    throw new Error("Forbidden")
  }

  const existing = await prisma.meet.findUnique({ where: { id: meetId } })
  if (!existing) throw new Error("Not found")

  const { deleteMeet: shouldDeleteMeet, deleteSwims } = options

  if (deleteSwims && !shouldDeleteMeet) {
    await prisma.swim.deleteMany({ where: { meetId } })
    await prisma.meet.update({
      where: { id: meetId },
      data: {
        relayResultsSummary: { entries: [] },
        resultsUrl: null,
        swimphoneUrl: null,
        resultStatusesSummary: { entries: [] },
      },
    })
    await syncTeamRecordsSafely()
  }

  if (shouldDeleteMeet) {
    await softDeleteMeet(meetId, Boolean(deleteSwims))
  } else if (deleteSwims) {
    try {
      await deleteStoredMeetFile(existing.resultsUrl)
    } catch (err) {
      console.error("Failed to delete results file for meet", meetId, err)
    }
  }

  revalidatePath("/meets/[id]", "page")
  revalidatePath("/meets", "page")
  return { ok: true, deletedMeet: shouldDeleteMeet }
}
