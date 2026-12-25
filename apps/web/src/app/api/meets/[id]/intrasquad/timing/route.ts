import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth/session"
import { resolveMeet, respond, versionParam } from "@/lib/intrasquad/http"
import { loadTiming, saveWatch } from "@/lib/intrasquad/watches"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** The heats to time, for anyone signed in. With ?version=, null unless the meet has moved on from it. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [session, { id }] = await Promise.all([getSession(), params])
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  return respond(async () => NextResponse.json(await loadTiming((await resolveMeet(id)).id, session.user.id, versionParam(req))))
}

/** Save one timer's time for a lane and answer with the heats as they now stand. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const [session, { id }] = await Promise.all([getSession(), params])
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  return respond(async () => {
    const { id: meetId } = await resolveMeet(id)
    await saveWatch(meetId, session.user.id, await req.json().catch(() => null))
    return NextResponse.json(await loadTiming(meetId, session.user.id))
  })
}
