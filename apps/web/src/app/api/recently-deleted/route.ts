import { NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { denied } from "@/lib/auth/denied"
import { getSession } from "@/lib/auth/session"
import { isStaffRole } from "@swimbuzz/shared"
import { listRecentlyDeleted, restoreDeleted, purgeDeletedNow } from "@/lib/recovery/recovery"

/** The refusal for anyone but staff, or null to go ahead. */
async function refusal() {
  const session = await getSession()
  return session && isStaffRole(session.user.role) ? null : denied(session)
}
function parseBody(body: unknown) {
  if (!body || typeof body !== "object") return null
  const { kind, id } = body as { kind?: unknown; id?: unknown }
  if (!["practice", "meet"].includes(kind as string) || typeof id !== "string" || !id) return null
  return { kind: kind as "practice" | "meet", id }
}
export async function GET() {
  const refused = await refusal()
  if (refused) return refused
  return NextResponse.json(await listRecentlyDeleted())
}
export async function POST(req: Request) {
  const refused = await refusal()
  if (refused) return refused
  const parsed = parseBody(await req.json().catch(() => null))
  if (!parsed) return NextResponse.json({ error: "Invalid recovery request" }, { status: 400 })
  if (!await restoreDeleted(parsed.kind, parsed.id)) {
    return NextResponse.json({ error: "This item was already restored or its recovery period has expired" }, { status: 409 })
  }
  revalidatePath("/", "layout")
  return NextResponse.json({ ok: true })
}
export async function DELETE(req: Request) {
  const refused = await refusal()
  if (refused) return refused
  const parsed = parseBody(await req.json().catch(() => null))
  if (!parsed) return NextResponse.json({ error: "Invalid recovery request" }, { status: 400 })
  if (!await purgeDeletedNow(parsed.kind, parsed.id)) {
    return NextResponse.json({ error: "This item was already restored or permanently deleted" }, { status: 409 })
  }
  revalidatePath("/", "layout")
  return NextResponse.json({ ok: true })
}
