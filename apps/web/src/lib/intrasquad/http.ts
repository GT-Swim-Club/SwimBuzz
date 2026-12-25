import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { isCuid } from "@/lib/slug"
import { IntrasquadError } from "./error"

/** The meet an id or slug names, or a 404. */
export async function resolveMeet(param: string) {
  const meet = await prisma.meet.findFirst({
    where: isCuid(param) ? { OR: [{ id: param }, { slug: param }] } : { slug: param },
    select: { id: true, slug: true },
  })
  if (!meet) throw new IntrasquadError("Not found", 404)
  return meet
}

/** Run a handler, answering an IntrasquadError with its message. */
export async function respond(handler: () => Promise<Response>): Promise<Response> {
  try {
    return await handler()
  } catch (err) {
    if (err instanceof IntrasquadError) return NextResponse.json({ error: err.message }, { status: err.status })
    throw err
  }
}
