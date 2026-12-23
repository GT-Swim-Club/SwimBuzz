import { CCS_ID_ERROR, isCcsId } from "@swimbuzz/shared"
import { prisma } from "@/lib/prisma"

/** A CCS ID that isn't 5 digits, or that another athlete already has. */
export class CcsIdError extends Error {}

/** The CCS ID to store for an edit (null clears it). Throws CcsIdError when it can't be used. */
export async function resolveCcsIdUpdate(raw: unknown, athleteId: string): Promise<string | null> {
  if (raw != null && typeof raw !== "string") throw new CcsIdError(CCS_ID_ERROR)
  const ccsId = raw?.trim() || null
  if (ccsId === null) return null
  if (!isCcsId(ccsId)) throw new CcsIdError(CCS_ID_ERROR)
  const owner = await prisma.athlete.findFirst({
    where: { ccsId, id: { not: athleteId } },
    select: { firstName: true, lastName: true },
  })
  if (owner) throw new CcsIdError(`${owner.firstName} ${owner.lastName} already has this CCS ID`)
  return ccsId
}
