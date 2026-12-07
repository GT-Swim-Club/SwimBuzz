import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth/session"
import { RecordInputError, teamAllRecordHistory } from "@/lib/records/records"

/** Every record event's history (SCY) for one gender, newest first: ?gender=F|M. */
export async function GET(req: Request) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const url = new URL(req.url)
  try {
    return NextResponse.json(await teamAllRecordHistory(url.searchParams.get("gender")))
  } catch (error) {
    if (error instanceof RecordInputError) return NextResponse.json({ error: error.message }, { status: 400 })
    throw error
  }
}
