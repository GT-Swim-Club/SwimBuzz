/** A typed time in ms: "2834" and "28.34" → 28.34, "10234" and "1:02.34" → 1:02.34. Null if it isn't one. */
export function parseTypedTime(raw: string): number | null {
  const text = raw.trim()
  let minutes: number
  let seconds: number
  let hundredths: number
  const written = text.match(/^(?:(\d{1,2}):)?(\d{1,2})\.(\d{1,2})$/)
  if (written) {
    minutes = Number(written[1] ?? 0)
    seconds = Number(written[2])
    hundredths = Number(written[3].padEnd(2, "0"))
  } else if (/^\d{3,6}$/.test(text)) {
    minutes = Number(text.slice(0, -4) || 0)
    seconds = Number(text.slice(-4, -2))
    hundredths = Number(text.slice(-2))
  } else {
    return null
  }
  if (seconds > 59) return null
  const ms = (minutes * 60 + seconds) * 1000 + hundredths * 10
  return ms > 0 ? ms : null
}

/** Digits alone, with a time's punctuation filled in: "283" → "2.83", "10234" → "1:02.34". */
function punctuated(text: string): string {
  const digits = text.replace(/\D/g, "").slice(0, 6)
  if (digits.length < 3) return digits
  const seconds = `${digits.slice(-4, -2)}.${digits.slice(-2)}`
  return digits.length > 4 ? `${digits.slice(0, -4)}:${seconds}` : seconds
}

/**
 * A time box's text after a change from `before`. Plain digits get their punctuation as they're typed;
 * once someone types their own, or deletes, the text stays as they have it.
 */
export function punctuateTypedTime(text: string, before: string): string {
  const next = text.replace(/[^\d:.]/g, "").slice(0, 8)
  const count = (value: string, kind: RegExp) => value.replace(kind, "").length
  const [digits, marks] = [count(next, /\D/g), count(next, /\d/g)]
  const [digitsBefore, marksBefore] = [count(before, /\D/g), count(before, /\d/g)]
  const deleted = digits < digitsBefore || (digits === digitsBefore && marks < marksBefore)
  if (deleted) return next
  if (marks <= marksBefore && before === punctuated(before)) return punctuated(next)
  return (
    next
      // Phone number pads have no colon: "1.02." is on its way to 1:02.34.
      .replace(/^(\d{1,2})\.(\d{2})\./, "$1:$2.")
      // "1:023" can only be going to 1:02.3.
      .replace(/^(\d{1,2}:\d{2})(\d{1,2})$/, "$1.$2")
  )
}

/** The timer's number pad, by row: a phone's own has no colon. Keys sharing a string share a space. */
export const TIME_PAD_ROWS = [["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"], [":.", "0", "<"]] as const

/** A time box's text after a key on that pad; "<" deletes. */
export function typeTimeKey(text: string, key: string): string {
  return punctuateTypedTime(key === "<" ? text.slice(0, -1) : text + key, text)
}
