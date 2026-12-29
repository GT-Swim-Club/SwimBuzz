import { RECORD_MARK, recordMarkLabel, type TeamRecordItem } from "@swimbuzz/shared"
import TimeMark from "@/components/ui/TimeMark"

/** The gold "*" on a record or Top 10 time added manually or swum at an unofficial meet; hovering it says which. */
export default function RecordMark({
  record,
  className = "",
}: {
  record: Pick<TeamRecordItem, "manual" | "unofficial">
  className?: string
}) {
  const label = recordMarkLabel(record)
  return <TimeMark show={!!label} mark={RECORD_MARK} label={label ?? ""} className={className} />
}
