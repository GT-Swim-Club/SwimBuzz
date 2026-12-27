import { NextResponse } from "next/server"
import { isStaffRole } from "@swimbuzz/shared"
import { denied } from "@/lib/auth/denied"
import { getSession } from "@/lib/auth/session"
import { parseSeason } from "@/lib/season"
import { seasonNationalsHolder } from "@/lib/qualifiers/nationals-meet"

/**
 * Which meet is a season's Nationals, for the meet form's Nationals switch (disabled while another
 * meet holds the season). A meet is made Nationals by saving it with that switch on.
 */
export async function GET(req: Request) {
  const session = await getSession()
  if (!session || !isStaffRole(session.user.role)) {
    return denied(session)
  }

  const season = parseSeason(new URL(req.url).searchParams.get("season"))
  if (!season) return NextResponse.json({ error: "Valid season is required" }, { status: 400 })

  return NextResponse.json({ meet: await seasonNationalsHolder(season) })
}
