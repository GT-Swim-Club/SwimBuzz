import { htmlToPlainText } from "@swimbuzz/shared"

/** Formatted text as one plain line, for a row that previews it. */
export function htmlPreview(html: string): string {
  return htmlToPlainText(html).replace(/\s+/g, " ").trim()
}
