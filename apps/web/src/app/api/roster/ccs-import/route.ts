import { NextResponse } from "next/server"
import { Prisma } from "@prisma/client"
import { isStaffRole } from "@swimbuzz/shared"
import { prisma } from "@/lib/prisma"
import { getSession } from "@/lib/auth/session"
import { parseSeason } from "@/lib/season"
import { readSheetImportSource } from "@/lib/meet/sheet-import-source"
import { normalizeNameMappings, normalizeRejectedNames } from "@/lib/athlete/athlete-match"
import { parseCcsMembers, resolveCcsImport } from "@/lib/athlete/ccs-import"

export const runtime = "nodejs"

/**
 * Staff: fill in athletes' CCS IDs from College Club Swimming's member table (CSV). Athletes from
 * every season are matched; no one is added, removed or otherwise changed. When a name may be
 * someone on the `?season=` roster still without an ID, nothing is saved until the re-run with
 * `paired: true`.
 */
export async function POST(req: Request) {
  const session = await getSession()
  if (!session || !isStaffRole(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }
  const season = parseSeason(new URL(req.url).searchParams.get("season"))
  if (!season) return NextResponse.json({ error: "Invalid season" }, { status: 400 })
  if (!(req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    return NextResponse.json({ error: "Upload a CSV file" }, { status: 400 })
  }

  const source = await readSheetImportSource(req)
  if ("error" in source) return NextResponse.json({ error: source.error }, { status: source.status })
  const parsed = parseCcsMembers(source.values)
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 })

  const athletes = await prisma.athlete.findMany({
    select: { id: true, firstName: true, lastName: true, preferredName: true, seasons: true, ccsId: true },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  })
  const { updates, unchanged, unclear, toPair } = resolveCcsImport(
    parsed.members,
    athletes,
    season,
    normalizeNameMappings(source.nameMappings),
    normalizeRejectedNames(source.rejectedNames)
  )

  const updated = new Set(updates.map((u) => u.athleteId))
  const stillMissing = athletes.filter((a) => a.seasons.includes(season) && !a.ccsId && !updated.has(a.id))
  if (toPair.length > 0 && !source.paired) {
    return NextResponse.json({
      pending: true,
      nameConfirmations: toPair,
      rosterForPairing: stillMissing.map((a) => ({ id: a.id, firstName: a.firstName, lastName: a.lastName })),
    })
  }

  if (req.signal.aborted) return new NextResponse(null, { status: 499 })
  if (updates.length > 0) {
    const rows = Prisma.join(updates.map((u) => Prisma.sql`(${u.athleteId}, ${u.ccsId})`))
    await prisma.$executeRaw`
      UPDATE "Athlete" AS a SET "ccsId" = v.ccs_id
      FROM (VALUES ${rows}) AS v(id, ccs_id)
      WHERE a.id = v.id`
  }

  return NextResponse.json({ updated: updates.length, unchanged, unclear, missing: stillMissing.length, skipped: parsed.skipped })
}
