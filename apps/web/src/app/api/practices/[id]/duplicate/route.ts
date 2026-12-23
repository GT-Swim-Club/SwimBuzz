import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth/session"
import { duplicatePracticeFor } from "@/lib/practice/practice-duplicate"

/**
 * Copies a practice as an unpublished draft dated today (mobile's Duplicate / Save a private
 * copy). Same logic as web's duplicatePractice server action. Body: `{ asPrivate?: boolean }`.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id } = await params
  const body = await req.json().catch(() => ({}))
  const result = await duplicatePracticeFor(session, id, { asPrivate: body?.asPrivate === true })
  if (!result.ok) {
    const status = result.error === "Not found" ? 404 : 403
    return NextResponse.json({ error: result.error }, { status })
  }
  return NextResponse.json({ id: result.id, slug: result.slug }, { status: 201 })
}
