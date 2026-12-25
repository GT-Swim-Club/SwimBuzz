import { NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { getSession } from "@/lib/auth/session"
import { meetPath } from "@/lib/slug"
import { isStaffRole, type IntrasquadCommand } from "@swimbuzz/shared"
import { runIntrasquadCommand } from "@/lib/intrasquad/commands"
import { IntrasquadError } from "@/lib/intrasquad/error"
import { resolveMeet, respond } from "@/lib/intrasquad/http"

export const runtime = "nodejs"
export const maxDuration = 60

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
