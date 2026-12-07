import { readFile } from "node:fs/promises"
import path from "node:path"
import { NextResponse } from "next/server"
import { attachmentDisposition, recordHistoryExportFilename } from "@swimbuzz/shared"
import { getSession } from "@/lib/auth/session"
import { RecordInputError, teamAllRecordHistory } from "@/lib/records/records"
import { RECORDS_LOGO_PATH } from "@/lib/records/records-card-pdf"
import { buildRecordHistoryPdf } from "@/lib/records/record-history-pdf"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * Every record event's history for one gender as a PDF, as the records page's History view shows it:
 * ?gender=F|M. Anyone signed in can see records, so anyone can export them.
 */
export async function GET(req: Request) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const url = new URL(req.url)
  try {
    const data = await teamAllRecordHistory(url.searchParams.get("gender"))
    // The club logo for the header, from apps/web/public (traced into this function in next.config.ts).
    const logoPng = await readFile(path.join(process.cwd(), "public", RECORDS_LOGO_PATH))
      .then((buffer) => new Uint8Array(buffer))
      .catch(() => null)
    const bytes = new Uint8Array(buildRecordHistoryPdf({ data, logoPng }).output("arraybuffer"))
    return new NextResponse(bytes, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": attachmentDisposition(recordHistoryExportFilename(data.gender)),
        "Cache-Control": "no-store",
      },
    })
  } catch (error) {
    if (error instanceof RecordInputError) return NextResponse.json({ error: error.message }, { status: 400 })
    throw error
  }
}
