import { NextResponse } from "next/server"
import type { Session } from "next-auth"

/**
 * The answer when a request fails a permission check: 401 without a session, 403 for the wrong
 * role. The mobile app only renews its hourly access token on a 401.
 */
export function denied(session: Session | null) {
  return session
    ? NextResponse.json({ error: "Forbidden" }, { status: 403 })
    : NextResponse.json({ error: "Unauthorized" }, { status: 401 })
}
