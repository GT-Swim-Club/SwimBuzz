import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth/session"
import { resolveMeet, respond } from "@/lib/intrasquad/http"
import { loadSignup, saveSignup } from "@/lib/intrasquad/signup"

export const runtime = "nodejs"

/** The signed-in athlete's sign-up: the events open to them and what they've entered. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id } = await params
  return respond(async () => NextResponse.json(await loadSignup((await resolveMeet(id)).id, session.user.id)))
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id } = await params
  return respond(async () => {
    const body = await req.json().catch(() => null)
    return NextResponse.json(await saveSignup((await resolveMeet(id)).id, session.user.id, body))
  })
}
