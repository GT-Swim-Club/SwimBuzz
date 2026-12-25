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

/** A time box's text as it's typed, its punctuation filled in from the digits: "283" → "2.83", "10234" → "1:02.34". */
export function punctuateTypedTime(text: string): string {
  const digits = text.replace(/\D/g, "").slice(0, 6)
  if (digits.length < 3) return digits
  const seconds = `${digits.slice(-4, -2)}.${digits.slice(-2)}`
  return digits.length > 4 ? `${digits.slice(0, -4)}:${seconds}` : seconds
}
