/** College Club Swimming IDs: 5 digits, kept as text so leading zeros survive. */
export const CCS_ID_LENGTH = 5
export const CCS_ID_ERROR = "CCS ID must be 5 digits, including any leading zeros"

export function isCcsId(value: string): boolean {
  return /^\d{5}$/.test(value)
}

/** A spreadsheet's CCS ID cell, with the leading zeros it drops put back; null if it isn't one. */
export function normalizeCcsId(raw: string): string | null {
  const digits = raw.trim()
  return /^\d{1,5}$/.test(digits) && Number(digits) > 0 ? digits.padStart(CCS_ID_LENGTH, "0") : null
}
