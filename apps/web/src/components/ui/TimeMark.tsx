import HoverDetail from "@/components/ui/HoverDetail"

/**
 * A gold mark before a time (the unofficial or manually added "*"); hovering it shows `label`.
 * Renders nothing when `show` is false, so it can sit before every time.
 *
 * By default it hangs off the time's left edge so times stay lined up in a column: the mark is
 * absolutely positioned out of an empty inline span, so it takes no room and — unlike an
 * inline-block — leaves no line-break opportunity before the time, so a snug cell can't drop the
 * time onto a line below the mark. `hang={false}` sets it inline, top-aligned like a superscript,
 * for a lone large time that isn't in a column. Either way it sits above a row's stretched link.
 */
export default function TimeMark({
  show,
  mark,
  label,
  hang = true,
  className = "",
}: {
  show?: boolean | null
  mark: string
  label: string
  hang?: boolean
  /** Classes for the mark itself (e.g. its size). */
  className?: string
}) {
  if (!show) return null
  const content = (
    <>
      <span aria-hidden>{mark}</span>
      <span className="sr-only">{`(${label}) `}</span>
      <HoverDetail label={label} textClassName="text-accent" />
    </>
  )
  if (!hang) {
    return <span className={`group relative z-[1] mr-1 inline-block align-top text-accent ${className}`}>{content}</span>
  }
  return (
    <span className="group relative z-[1] text-accent">
      <span className={`absolute right-0 whitespace-nowrap pr-px ${className}`}>{content}</span>
    </span>
  )
}
