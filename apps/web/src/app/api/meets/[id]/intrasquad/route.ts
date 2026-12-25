import { NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { getSession } from "@/lib/auth/session"
import { meetPath } from "@/lib/slug"
import { isStaffRole, type IntrasquadCommand } from "@swimbuzz/shared"
import { runIntrasquadCommand } from "@/lib/intrasquad/commands"
import { prisma } from "@/lib/prisma"
import { loadIntrasquadState } from "@/lib/intrasquad/load"
import { resolveMeet, respond, versionParam } from "@/lib/intrasquad/http"
import { IntrasquadError } from "@swimbuzz/shared/intrasquad"

export const runtime = "nodejs"
export const maxDuration = 60

/** The whole meet, for staff. With ?version=, null unless it has moved on from that one. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [session, { id }] = await Promise.all([getSession(), params])
  if (!session || !isStaffRole(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  return respond(async () => {
    const meet = await resolveMeet(id)
    const version = versionParam(req)
    if (version != null) {
      const run = await prisma.intrasquad.findUnique({ where: { meetId: meet.id }, select: { version: true } })
      if (run && run.version <= version) return NextResponse.json(null)
    }
    const state = await loadIntrasquadState(meet.id)
    if (!state) throw new IntrasquadError("Not an intrasquad", 404)
    return NextResponse.json(state)
  })
}

/** Run one staff command (IntrasquadCommand) and answer with the whole meet as it now stands. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  // Side by side: a slow answer here is a button that feels stuck.
  const [session, found] = await Promise.all([getSession(), resolveMeet(id).catch((err: unknown) => ({ err }))])
  if (!session || !isStaffRole(session.user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  return respond(async () => {
    const command = (await req.json().catch(() => null)) as IntrasquadCommand | null
    if (!command || typeof command !== "object") throw new IntrasquadError("Unknown action")
    if ("err" in found) throw found.err
    const meet = found
    const state = await runIntrasquadCommand(meet.id, command, session.user.id)
    revalidatePath(meetPath(meet.slug ?? meet.id))
    return NextResponse.json(state)
  })
}
