import { NextResponse } from "next/server"
import { attachmentDisposition, isStaffRole } from "@swimbuzz/shared"
import { getSession } from "@/lib/auth/session"
import { loadHytekEntries } from "@/lib/meet/hytek-entries"
import { buildHytekEntriesFile, hytekEntriesFileName, zipSingleFile } from "@/lib/meet/hytek-file"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * Staff: the meet's entries as a zipped Hy-Tek .hy3 file. `?check=1` returns what's in it and what's
 * missing instead; the file is refused (409) while anything is.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session || !isStaffRole(session.user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { id } = await params
  const result = await loadHytekEntries(id)
  if (!result) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const { check, entries } = result

  const headers = { "Cache-Control": "no-store" }
  if (new URL(req.url).searchParams.get("check")) return NextResponse.json(check, { headers })
  if (check.athletes.length > 0 || check.problems.length > 0) {
    return NextResponse.json({ error: "Some entries are missing details Hy-Tek needs.", check }, { status: 409, headers })
  }

  const name = hytekEntriesFileName(entries)
  const zip = zipSingleFile(`${name}.hy3`, buildHytekEntriesFile(entries), entries.createdAt)
  return new NextResponse(new Uint8Array(zip), {
    headers: {
      ...headers,
      "Content-Type": "application/zip",
      "Content-Disposition": attachmentDisposition(`${name}.zip`),
    },
  })
}
