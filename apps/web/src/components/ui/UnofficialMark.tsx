import { UNOFFICIAL_MARK, unofficialLabel } from "@swimbuzz/shared"
import TimeMark from "@/components/ui/TimeMark"

/** The gold "*" before a time from an unofficial meet (an intrasquad); hovering it says "Unofficial". */
export default function UnofficialMark({
  unofficial,
  hang,
  className = "",
}: {
  unofficial?: boolean | null
  /** See TimeMark: false sets the mark inline instead of hanging it off the time's left edge. */
  hang?: boolean
  className?: string
}) {
  return (
    <TimeMark show={unofficial} mark={UNOFFICIAL_MARK} label={unofficialLabel()} hang={hang} className={className} />
  )
}
