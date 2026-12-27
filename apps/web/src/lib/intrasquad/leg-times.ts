import { intrasquadEntryName, type IntrasquadEventItem } from "@swimbuzz/shared"
import { entrySwims, IntrasquadError } from "@swimbuzz/shared/intrasquad"

const MAX_TIME_MS = 60 * 60 * 1000

export const validTime = (ms: unknown): ms is number =>
  typeof ms === "number" && Number.isInteger(ms) && ms > 0 && ms < MAX_TIME_MS

/** A relay entry's times in a request, checked; undefined when it has none to save, as phones not yet updated send. */
export function parseLegMs(event: Pick<IntrasquadEventItem, "event" | "gender" | "isRelay">, raw: unknown): number[] | undefined {
  if (raw == null || !event.isRelay) return undefined
  if (!Array.isArray(raw) || !raw.every((ms) => ms === 0 || validTime(ms)) || (raw.length > 0 && raw.length !== entrySwims(event).length)) {
    throw new IntrasquadError(`Check the times for the ${intrasquadEntryName(event)}`)
  }
  return raw.some(Boolean) ? raw : []
}
