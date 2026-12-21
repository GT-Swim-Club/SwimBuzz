"use client"

import { Fragment, useState } from "react"
import { AppIcon } from "@/components/ui/AppIcon"
import HoverDetail from "@/components/ui/HoverDetail"
import Modal, { ModalFooter } from "@/components/ui/Modal"
import { SegmentedToggle, segmentedOptionClass } from "@/components/ui/SegmentedToggle"
import { toolbarIconButtonClass, useToolbarCondensed } from "@/components/ui/FluidToolbar"
import type { EventsAndCuts, EventsAndCutsSide } from "@/lib/qualifiers/events-and-cuts"

const LABEL = "Events & Cuts"
const linkClass = "shrink-0 whitespace-nowrap px-1 text-sm text-accent hover:underline"
const MISSING = "—"

type Gender = "women" | "men"
const GENDERS: [Gender, string][] = [
  ["women", "Women"],
  ["men", "Men"],
]

type TimeColumn = { head: string; marked: boolean; pick: (side: EventsAndCutsSide) => string | null }

/** Column heads like the PDF's: small grey caps. */
const headClass = "px-1.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-foreground-tertiary"
const timeCellClass = "whitespace-nowrap px-1.5 py-1.5 text-center font-mono text-[13px] tabular-nums"
const numberCellClass = "w-10 px-2.5 py-1.5 text-sm font-semibold tabular-nums text-accent"

/** One session's table, mirrored around the event like the qualifiers PDF's order of events. */
function SessionTable({
  label,
  rows,
  data,
  timeColumns,
}: {
  label: string | null
  rows: EventsAndCuts["sessions"][number]["rows"]
  data: EventsAndCuts
  timeColumns: TimeColumn[]
}) {
  const { numbered, showHeats } = data
  const head = (column: TimeColumn) => (
    <th key={column.head} scope="col" className={`${headClass} text-center`}>
      {column.head}
      {column.marked ? "*" : ""}
    </th>
  )
  const timeCells = (side: EventsAndCutsSide | null, columns: TimeColumn[]) =>
    columns.map((column) => {
      // A side without the event stays blank; one with it shows a dash for each missing time.
      const value = side ? column.pick(side) : null
      return (
        <td key={column.head} className={`${timeCellClass} ${value ? "text-foreground" : "text-foreground-tertiary"}`}>
          {side ? value || MISSING : null}
        </td>
      )
    })
  const heatsCell = (side: EventsAndCutsSide | null) => (
    <td className="px-1.5 py-1.5 text-center text-[13px] tabular-nums text-foreground-secondary">{side?.heats ?? null}</td>
  )
  const columnCount = 1 + 2 * (timeColumns.length + (numbered ? 1 : 0) + (showHeats ? 1 : 0))

  return (
    <div className="overflow-hidden rounded-xl border border-border max-sm:hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[36rem] border-collapse">
          <thead>
            {label ? (
              <tr>
                <th
                  colSpan={columnCount}
                  scope="colgroup"
                  className="border-b border-border bg-background-layout px-3 py-1.5 text-center text-xs font-semibold uppercase tracking-wider text-accent"
                >
                  {label}
                </th>
              </tr>
            ) : null}
            <tr className="border-b border-border">
              {numbered ? <th scope="col" className={`${headClass} pl-2.5 text-left`}>Women</th> : null}
              {showHeats ? <th scope="col" className={`${headClass} text-center`}>Heats</th> : null}
              {!numbered && timeColumns.length === 1 ? (
                <th scope="col" className={`${headClass} text-center`}>
                  Women
                </th>
              ) : (
                timeColumns.map(head)
              )}
              <th scope="col" className={`${headClass} text-center`}>Event</th>
              {!numbered && timeColumns.length === 1 ? (
                <th scope="col" className={`${headClass} text-center`}>
                  Men
                </th>
              ) : (
                [...timeColumns].reverse().map(head)
              )}
              {showHeats ? <th scope="col" className={`${headClass} text-center`}>Heats</th> : null}
              {numbered ? <th scope="col" className={`${headClass} pr-2.5 text-right`}>Men</th> : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={`${row.event}-${index}`} className="border-t border-border-subtle first:border-t-0">
                {numbered ? <td className={`${numberCellClass} text-left`}>{row.women?.number ?? null}</td> : null}
                {showHeats ? heatsCell(row.women) : null}
                {timeCells(row.women, timeColumns)}
                <td className="whitespace-nowrap px-2 py-1.5 text-center text-[13px] text-foreground">{row.event}</td>
                {timeCells(row.men, [...timeColumns].reverse())}
                {showHeats ? heatsCell(row.men) : null}
                {numbered ? <td className={`${numberCellClass} text-right`}>{row.men?.number ?? null}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/**
 * A session's table on a phone, where the mirrored table can't fit: one gender's events (number,
 * event with its heats, then the times), picked by the modal's Women | Men toggle.
 */
function GenderSessionTable({
  label,
  rows,
  data,
  timeColumns,
  gender,
}: {
  label: string | null
  rows: EventsAndCuts["sessions"][number]["rows"]
  data: EventsAndCuts
  timeColumns: TimeColumn[]
  gender: Gender
}) {
  const { numbered, showHeats } = data
  const sides = rows.flatMap((row) => {
    const side = row[gender]
    return side ? [{ event: row.event, side }] : []
  })
  if (!sides.length) return null
  const columnCount = (numbered ? 1 : 0) + 1 + timeColumns.length

  return (
    <div className="overflow-hidden rounded-xl border border-border sm:hidden">
      <table className="w-full border-collapse">
        <thead>
          {label ? (
            <tr>
              <th
                colSpan={columnCount}
                scope="colgroup"
                className="border-b border-border bg-background-layout px-3 py-1.5 text-center text-xs font-semibold uppercase tracking-wider text-accent"
              >
                {label}
              </th>
            </tr>
          ) : null}
          <tr className="border-b border-border">
            {numbered ? <th scope="col" className={`${headClass} w-8 pl-2.5 text-left`}>#</th> : null}
            <th scope="col" className={`${headClass} text-left`}>Event</th>
            {timeColumns.map((column) => (
              <th key={column.head} scope="col" className={`${headClass} text-right last:pr-2.5`}>
                {column.head}
                {column.marked ? "*" : ""}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sides.map(({ event, side }, index) => (
            <tr key={`${event}-${index}`} className="border-t border-border-subtle first:border-t-0">
              {numbered ? <td className="py-1.5 pl-2.5 pr-1 text-sm font-semibold tabular-nums text-accent">{side.number}</td> : null}
              <td className="px-1.5 py-1.5 text-[13px] leading-tight text-foreground">
                {event}
                {showHeats && side.heats != null ? (
                  <span className="block text-[11px] text-foreground-tertiary">
                    {side.heats} {side.heats === 1 ? "heat" : "heats"}
                  </span>
                ) : null}
              </td>
              {timeColumns.map((column) => {
                const value = column.pick(side)
                return (
                  <td
                    key={column.head}
                    className={`whitespace-nowrap px-1.5 py-1.5 text-right font-mono text-[13px] tabular-nums last:pr-2.5 ${
                      value ? "text-foreground" : "text-foreground-tertiary"
                    }`}
                  >
                    {value || MISSING}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * "Events & Cuts" in the Nationals toolbar (an icon button once the toolbar condenses): the
 * season's Nationals order of events a session per table, with last season's Nationals champion
 * and 24th place times and this season's cuts, as the qualifiers PDF opens with. Without a
 * Nationals meet, the standards' events and cuts alone.
 */
export default function EventsAndCutsModal({ data }: { data: EventsAndCuts }) {
  const [open, setOpen] = useState(false)
  // Phones show one gender at a time (see GenderSessionTable).
  const [gender, setGender] = useState<Gender>("women")
  const condensed = useToolbarCondensed()
  const marked = Boolean(data.placeTimesNote)
  // Outside in, on the women's side: CHAMP, 24TH, then the cut beside the event.
  const timeColumns: TimeColumn[] = [
    ...(data.showPlaceTimes
      ? [
          { head: "Champ", marked, pick: (side: EventsAndCutsSide) => side.champion },
          { head: "24th", marked, pick: (side: EventsAndCutsSide) => side.twentyFourth },
        ]
      : []),
    { head: "Cut", marked: false, pick: (side: EventsAndCutsSide) => side.cut },
  ]

  return (
    <div className="relative inline-flex shrink-0">
      {/* Width probe: the full link's width, which FluidToolbar measures in either mode (see ToolbarSelect). */}
      <div aria-hidden className="pointer-events-none invisible absolute left-0 top-0 h-0 w-0 overflow-hidden">
        <span data-measure className={`inline-block ${linkClass}`}>
          {LABEL}
        </span>
      </div>
      {condensed ? (
        <button type="button" onClick={() => setOpen(true)} aria-label={LABEL} className={toolbarIconButtonClass}>
          <AppIcon name="eventOrder" className="h-4 w-4" />
          <HoverDetail label={LABEL} />
        </button>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className={linkClass}>
          {LABEL}
        </button>
      )}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={LABEL}
        headerClassName="text-center"
        maxWidth="3xl"
        footer={
          <ModalFooter className="items-center">
            {data.placeTimesNote ? (
              <p className="mr-auto text-xs text-foreground-tertiary">*{data.placeTimesNote}</p>
            ) : null}
            <button
              type="button"
              onClick={() => setOpen(false)}
              className={`rounded-lg border border-border px-4 py-2.5 text-sm font-medium hover:bg-fill ${
                data.placeTimesNote ? "" : "flex-1"
              }`}
            >
              Done
            </button>
          </ModalFooter>
        }
      >
        <div className="sm:hidden">
          <SegmentedToggle
            selectedIndex={GENDERS.findIndex(([value]) => value === gender)}
            fullWidth
            className="rounded-lg border border-border bg-background"
          >
            {GENDERS.map(([value, text]) => (
              <button
                key={value}
                type="button"
                aria-pressed={value === gender}
                onClick={() => setGender(value)}
                className={segmentedOptionClass(value === gender)}
              >
                {text}
              </button>
            ))}
          </SegmentedToggle>
        </div>
        {data.sessions.map((session, index) => (
          <Fragment key={index}>
            <SessionTable label={session.label} rows={session.rows} data={data} timeColumns={timeColumns} />
            <GenderSessionTable
              label={session.label}
              rows={session.rows}
              data={data}
              timeColumns={timeColumns}
              gender={gender}
            />
          </Fragment>
        ))}
      </Modal>
    </div>
  )
}
