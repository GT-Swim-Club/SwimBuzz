/** Club season runs Sep–Aug; infer from a "YYYY-MM-DD" day key (zoned or UTC, caller's choice). */
export function seasonFromDate(dayKey: string): string {
  const [yearStr, monthStr] = dayKey.split("-")
  const year = parseInt(yearStr ?? "", 10)
  const month = parseInt(monthStr ?? "", 10) - 1
  if (month >= 8) return `${year}-${year + 1}`
  return `${year - 1}-${year}`
}

/** The season running right now (Sep–Aug boundary). */
export function currentSeason(): string {
  return seasonFromDate(new Date().toISOString().slice(0, 10))
}

/**
 * Newest season that should exist: the next one opens 1 June (UTC) so staff can
 * plan it over the summer, ahead of `currentSeason()` flipping in September.
 */
export function latestSeason(date: Date = new Date()): string {
  const year = date.getUTCFullYear()
  return date.getUTCMonth() >= 5 ? `${year}-${year + 1}` : `${year - 1}-${year}`
}

/**
 * Default pick from a latest-first season list: the running season if listed,
 * so June–Aug doesn't jump ahead to the newly opened one; else the newest.
 */
export function defaultSeason(seasons: string[]): string | undefined {
  const current = currentSeason()
  return seasons.includes(current) ? current : seasons[0]
}

/** Whole years old on a calendar day, from a "YYYY-MM-DD" birth date. */
function ageOn(dob: { y: number; m: number; d: number }, y: number, m: number, d: number): number {
  return y - dob.y - (m < dob.m || (m === dob.m && d < dob.d) ? 1 : 0)
}

/**
 * The ages someone was over a season (1 Sep – 31 Aug) from a "YYYY-MM-DD" birth date: [at the
 * start, at the end], equal when the birthday falls on the season's first day. Null without a
 * usable birth date or season.
 */
export function seasonAgeRange(dobDayKey: string | null | undefined, season: string): [number, number] | null {
  const dob = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dobDayKey ?? "")
  const years = /^(\d{4})-(\d{4})$/.exec(season)
  if (!dob || !years) return null
  const birth = { y: Number(dob[1]), m: Number(dob[2]), d: Number(dob[3]) }
  const start = ageOn(birth, Number(years[1]), 9, 1)
  const end = ageOn(birth, Number(years[2]), 8, 31)
  if (end < 0) return null
  return [Math.max(0, start), end]
}

/** "Age 19–20", or "Age 20" when the age held all season; null without a birth date. */
export function formatSeasonAge(dobDayKey: string | null | undefined, season: string): string | null {
  const range = seasonAgeRange(dobDayKey, season)
  if (!range) return null
  return range[0] === range[1] ? `Age ${range[0]}` : `Age ${range[0]}–${range[1]}`
}
