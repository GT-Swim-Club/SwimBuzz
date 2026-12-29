import { Text } from "react-native"
import { RECORD_MARK, recordMarkLabel, recordMarkLabels, type TeamRecordItem } from "@swimbuzz/shared"
import { usePalette } from "@swimbuzz/ui"
import { spacing } from "@swimbuzz/tokens"

type Marked = Pick<TeamRecordItem, "manual" | "unofficial">

/** The gold "*" on a record or Top 10 time that was added manually or swum at an unofficial meet. */
export function RecordMark({ record }: { record: Marked }) {
  const c = usePalette()
  return recordMarkLabel(record) ? <Text style={{ color: c.accent }}>{RECORD_MARK}</Text> : null
}

/** What the "*"s on these times mean, a line each; nothing when none has one. */
export function RecordFootnote({ records }: { records: readonly Marked[] }) {
  const c = usePalette()
  const labels = recordMarkLabels(records)
  if (labels.length === 0) return null
  return (
    <Text style={{ color: c.textSecondary, fontSize: 13, marginBottom: spacing.md }}>
      {labels.map((label, i) => (
        <Text key={label}>
          {i > 0 ? "\n" : ""}
          <Text style={{ color: c.accent }}>{RECORD_MARK}</Text> {label}
        </Text>
      ))}
    </Text>
  )
}
