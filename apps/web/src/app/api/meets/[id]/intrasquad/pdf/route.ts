import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth/session"
import { prisma } from "@/lib/prisma"
import { attachmentDisposition, isStaffRole, meetHeaderDetails } from "@swimbuzz/shared"
import { loadMeetIconPng } from "@/lib/meet/meet-icon-png"
import { resolveMeet, respond } from "@/lib/intrasquad/http"
import { loadIntrasquadState } from "@/lib/intrasquad/load"
import { buildIntrasquadPdf, INTRASQUAD_PDFS, intrasquadPdfFilename, type IntrasquadPdfKind } from "@/lib/intrasquad/pdf"
import { IntrasquadError } from "@swimbuzz/shared/intrasquad"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * One of the meet's printouts (?kind=psych|heats|timers|results). Staff can print any of them
 * any time; everyone else gets the psych and heat sheets once they're final, and posted results.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id } = await params
  const kind = new URL(req.url).searchParams.get("kind") as IntrasquadPdfKind | null
  return respond(async () => {
    if (!kind || !(kind in INTRASQUAD_PDFS)) throw new IntrasquadError("Not found", 404)
    const { id: meetId } = await resolveMeet(id)
    const [state, meet] = await Promise.all([
      loadIntrasquadState(meetId),
      prisma.meet.findUnique({
        where: { id: meetId },
        select: { name: true, location: true, school: true, startsAt: true, endsAt: true, timeZone: true, unofficial: true, iconUrl: true },
      }),
    ])
    if (!state || !meet) throw new IntrasquadError("Not found", 404)
    const ready = kind === "results" ? state.events.some((e) => e.posted) : state.heatSheetFinal && (kind === "psych" || kind === "heats")
    if (!ready && (!isStaffRole(session.user.role) || kind === "results")) throw new IntrasquadError("Not posted yet", 404)
    const pdf = buildIntrasquadPdf({
      kind,
      meetName: meet.name,
      details: meetHeaderDetails(meet),
      iconPng: await loadMeetIconPng(meet.iconUrl),
      state,
    })
    return new NextResponse(new Uint8Array(pdf.output("arraybuffer")), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": attachmentDisposition(intrasquadPdfFilename(kind, meet.name)),
        "Cache-Control": "no-store",
      },
    })
  })
}
