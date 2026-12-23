/** Wall-clock date/hour/minute that `instant` falls on in `timeZone`. */
export function utcToZonedParts(
  instant: Date,
  timeZone: string
): { dateStr: string; hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(instant)
  const map: Record<string, string> = {}
  for (const part of parts) if (part.type !== "literal") map[part.type] = part.value
  return {
    dateStr: `${map.year}-${map.month}-${map.day}`,
    hour: Number(map.hour),
    minute: Number(map.minute),
  }
}

/** "YYYY-MM-DD" for the calendar day an instant falls on in `timeZone`. Replaces utcDayKey for every practice/meet grouping call site. */
export function zonedDayKey(instant: Date | string, timeZone: string): string {
  const date = instant instanceof Date ? instant : new Date(instant)
  return utcToZonedParts(date, timeZone).dateStr
}
