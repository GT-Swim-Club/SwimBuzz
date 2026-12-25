import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { buildMeetData, MeetInputError, toPrismaMeetWriteData } from "@/lib/meet/meet-input"
import { resolveEventOrderForPacket } from "@/lib/meet/meet-packet-parse"
import { attachSheetSummariesOnCreate } from "@/lib/meet/meet-sheet-resolve"
import { MeetImportValidationError } from "@/lib/meet/meet-import-validate"
import {
  detectMeetResourceDrops,
  notifyMeetRosterOfInfoDrops } from "@/lib/meet/meet-roster-notify"
import { uniqueMeetSlug } from "@/lib/slug"
import { adoptPendingMeetFiles, nameMeetImages, type MeetStoredFiles } from "@/lib/meet/meet-storage"
import { getSession } from "@/lib/auth/session"
import { isStaffRole } from "@swimbuzz/shared"
import { applyMeetNationals, assertNationalsAvailable } from "@/lib/qualifiers/nationals-meet"
import { applyMeetIntrasquad } from "@/lib/intrasquad/settings"
import { IntrasquadError } from "@swimbuzz/shared/intrasquad"

export const runtime = "nodejs"
export const maxDuration = 300

export async function GET() {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  // MeetSummary only — not the sheet summaries, relay drafts and other JSON the list never shows.
  const meets = await prisma.meet.findMany({
    orderBy: { startsAt: "desc" },
    select: {
      id: true,
      slug: true,
      name: true,
      location: true,
      startsAt: true,
      endsAt: true,
      hasStartTime: true,
      timeZone: true,
      course: true,
      season: true,
      iconUrl: true,
      bannerUrl: true,
      _count: { select: { swims: true } },
    }})

  return NextResponse.json(meets, {
    headers: { "Cache-Control": "private, max-age=30, stale-while-revalidate=300" }})
}

export async function POST(req: Request) {
  const session = await getSession()
  if (!session || !isStaffRole(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const body = await req.json()

  try {
    const data = buildMeetData(body, { requireName: true, requireStartDate: true })

    let packetParsed = false
    let packetWarning: string | null = null
    if (data.packetUrl) {
      try {
        data.eventOrder = await resolveEventOrderForPacket(session.user.id, data.packetUrl as string)
        packetParsed = true
      } catch (err) {
        console.error("Meet packet parse failed:", err)
        data.eventOrder = null
        packetWarning = err instanceof Error ? err.message : "Meet packet could not be parsed"
      }
    }

    const season = data.season as string
    const nationals = body.nationals === true
    if (nationals) await assertNationalsAvailable(season, null)
    const { sheetDrops } = await attachSheetSummariesOnCreate(session.user.id, season, data)

    const resourceDrops = detectMeetResourceDrops(
      {
        packetUrl: null,
        resultsUrl: null,
        swimphoneUrl: null,
        liveStreamUrl: null,
        rideSignUpsUrl: null,
        roomsUrl: null,
        hotel: null,
        packingList: null,
        itinerary: null},
      data,
      { packetParsed }
    )

    const slug = await uniqueMeetSlug(data.name as string, {
      startsAt: data.startsAt as Date | null | undefined,
      timeZone: data.timeZone as string | undefined,
    })
    const images = await nameMeetImages(data)
    if (req.signal.aborted) {
      await images.rollback()
      return new NextResponse(null, { status: 499 })
    }
    const created = await prisma.meet
      .create({
        data: {
          ...(toPrismaMeetWriteData(data) as Parameters<typeof prisma.meet.create>[0]["data"]),
          slug}})
      .catch(async (err) => {
        await images.rollback()
        throw err
      })
    await images.commit()

    // Files uploaded while the meet didn't exist yet wait in pending/ — move them into its folder.
    let meet = created
    const adoption = await adoptPendingMeetFiles(created as MeetStoredFiles & { id: string })
    if (adoption.patch) {
      try {
        meet = await prisma.meet.update({
          where: { id: created.id },
          data: toPrismaMeetWriteData(adoption.patch),
        })
        await adoption.commit()
      } catch (err) {
        console.error("Failed to point the new meet at its moved files:", err)
        await adoption.rollback()
      }
    }

    if (nationals) await applyMeetNationals(meet.id, meet.season, true)
    await applyMeetIntrasquad(meet.id, body)

    notifyMeetRosterOfInfoDrops({
      meetId: meet.id,
      meetName: meet.name,
      drops: [...sheetDrops, ...resourceDrops]})
    return NextResponse.json({ ...meet, packetWarning }, { status: 201 })
  } catch (err) {
    if (err instanceof MeetInputError || err instanceof IntrasquadError) {
      return NextResponse.json({ error: err.message }, { status: 400 })
    }
    if (err instanceof MeetImportValidationError) {
      return NextResponse.json({ error: err.message }, { status: 400 })
    }
    throw err
  }
}
