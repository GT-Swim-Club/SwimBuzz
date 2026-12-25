import { Skeleton } from "@/components/ui/Skeleton"
import type { ListLayout } from "@/lib/list-layout"

const boxClass = "flex h-[42px] items-center rounded-lg border border-border-secondary bg-background"
const galleryGridClass = "grid grid-cols-[repeat(auto-fill,minmax(max(min(300px,100%),calc((100%-36px)/4)),1fr))] gap-3"
/** Per-row widths, varied so the rows don't look stamped. */
const NAME_WIDTHS = ["w-28", "w-36", "w-24", "w-32", "w-28", "w-20", "w-36", "w-24"]
const LINE_COUNTS = [2, 4, 1, 3, 1, 2, 3, 1]

/**
 * Mirrors the Nationals toolbar: search box, Events & Cuts, the Gender
 * and Season selects, the three-dot menu, then the List/Gallery toggle. Phones get
 * FluidToolbar's collapsed search button instead of the box, and the selects fold
 * into the menu (the real switches are measured; sm approximates them).
 */
function ToolbarSkeleton() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className={`${boxClass} min-w-[200px] flex-1 px-3 max-sm:hidden`}>
        <Skeleton className="h-3.5 w-36 max-w-full" />
      </div>
      <div className="flex max-w-full flex-wrap items-center gap-3 max-sm:flex-1">
        <div className={`${boxClass} mr-auto w-[42px] justify-center sm:hidden`}>
          <Skeleton className="h-4 w-4" />
        </div>
        <div className={`${boxClass} px-3`}>
          <Skeleton className="h-3.5 w-[88px]" />
        </div>
        {["w-8", "w-20"].map((w, i) => (
          <div key={i} className={`${boxClass} gap-3 px-3 max-sm:hidden`}>
            <Skeleton className={`h-3.5 ${w}`} />
            <Skeleton className="h-3 w-3" />
          </div>
        ))}
        <div className={`${boxClass} w-[42px] justify-center`}>
          <Skeleton className="h-4 w-4" />
        </div>
        <div className={`${boxClass} gap-1 p-1`}>
          <Skeleton className="h-8 w-8 rounded-md" />
          <div className="flex h-8 w-8 items-center justify-center">
            <Skeleton className="h-4 w-4" />
          </div>
        </div>
      </div>
    </div>
  )
}

// QualifiersList's columns (qualifierRowCols without the rank column, athleteGroupCols / eventGroupCols).
const LIST_COLS =
  "md:grid-cols-[minmax(8rem,12rem)_5rem_5rem_minmax(0,1fr)_7rem] xl:grid-cols-[minmax(10rem,1.5fr)_minmax(5rem,1fr)_minmax(5rem,1fr)_minmax(10rem,3fr)_minmax(7rem,1fr)]"
const GROUP_COLS = {
  athlete: "lg:grid-cols-[13rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,1fr)]",
  event: "lg:grid-cols-[16rem_minmax(0,1fr)] xl:grid-cols-[19rem_minmax(0,1fr)]",
}
const rowGridClass = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 max-sm:px-3 md:gap-x-2"

/**
 * A swim line: lead, time, margin, meet and date (QualifiersList's columns). Phones: lead and time
 * (with margin), then meet · date beside the rank.
 */
function SwimLineSkeleton({ lead, badge }: { lead: string; badge: boolean }) {
  return (
    <div className={`${rowGridClass} ${LIST_COLS} gap-y-1.5 border-t border-border-subtle py-2.5 first:border-t-0`}>
      <div className="flex min-w-0 items-center gap-2">
        {badge ? <Skeleton className="h-5 w-5 shrink-0 rounded-full" /> : null}
        <Skeleton className={`h-4 max-w-full ${lead}`} />
      </div>
      <Skeleton className="h-4 w-14 justify-self-end max-md:col-start-2 max-md:row-start-1 max-md:w-24" />
      <Skeleton className="h-4 w-12 justify-self-end max-md:hidden" />
      <Skeleton className="h-4 w-40 max-w-full max-md:col-start-1 max-md:row-start-2 md:ml-12" />
      <Skeleton className="h-4 w-24 max-md:hidden" />
      <Skeleton className="h-3.5 w-20 justify-self-end md:hidden max-md:col-start-2 max-md:row-start-2" />
    </div>
  )
}

/** The list: column labels atop it, then each group's name beside (lg+) or above its swims. */
function ListSkeleton({ byEvent }: { byEvent: boolean }) {
  const groupCols = byEvent ? GROUP_COLS.event : GROUP_COLS.athlete
  return (
    <div className="overflow-hidden rounded-xl border border-border-secondary bg-background">
      <div className={`border-b border-border-secondary max-md:hidden lg:grid ${groupCols}`}>
        <div className="py-3 pl-4 max-lg:hidden">
          <Skeleton className="h-2.5 w-14" />
        </div>
        <div className={`${rowGridClass} ${LIST_COLS} py-3`}>
          <Skeleton className="h-2.5 w-12" />
          <Skeleton className="h-2.5 w-9 justify-self-end" />
          <Skeleton className="h-2.5 w-12 justify-self-end" />
          <Skeleton className="h-2.5 w-9 md:ml-12" />
          <Skeleton className="h-2.5 w-9 justify-self-end" />
        </div>
      </div>
      <div>
        {NAME_WIDTHS.map((name, i) => (
          <div key={i} className={`border-t border-border-secondary first:border-t-0 lg:grid ${groupCols}`}>
            <div className="flex h-[22px] box-content items-center gap-2.5 px-4 pb-1.5 pt-3.5 max-sm:px-3 lg:py-2.5">
              <Skeleton className={`shrink-0 rounded-full ${byEvent ? "h-[26px] w-[26px]" : "h-8 w-8"}`} />
              <Skeleton className={`h-4 ${byEvent ? "w-28" : name}`} />
              {byEvent ? <Skeleton className="h-3 w-12" /> : null}
            </div>
            <div className="min-w-0">
              {Array.from({ length: LINE_COUNTS[i] }, (_, j) => (
                <SwimLineSkeleton
                  key={j}
                  badge={!byEvent}
                  lead={byEvent ? NAME_WIDTHS[(i + j + 3) % NAME_WIDTHS.length] : "w-16"}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/** Same slot as QualifiersView's JumpRail: just right of the list, out in the page's right margin. */
function RailSkeleton({ count = 26 }: { count?: number }) {
  return (
    <div className="jump-rail-slot">
      <div className="flex flex-col items-center gap-[7px] py-[5px]">
        {Array.from({ length: count }, (_, i) => (
          <Skeleton key={i} className={`h-2.5 rounded-sm ${count === 26 ? "w-2.5" : "w-3.5"}`} />
        ))}
      </div>
    </div>
  )
}

function GallerySkeleton({ byEvent }: { byEvent: boolean }) {
  return (
    <div className={galleryGridClass}>
      {NAME_WIDTHS.map((name, i) => (
        <div key={i} className="flex flex-col rounded-xl border border-border-secondary bg-background p-4">
          {byEvent ? (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Skeleton className="h-[21px] w-[21px] shrink-0 rounded-full" />
                <Skeleton className="h-4 w-28" />
              </div>
              <Skeleton className="h-3 w-24" />
            </div>
          ) : (
            <div className="flex items-center gap-2.5">
              <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
              <div className="flex flex-col gap-1.5">
                <Skeleton className={`h-4 ${name}`} />
                <Skeleton className="h-3 w-20" />
              </div>
            </div>
          )}
          <div className="mt-3 flex flex-col gap-1">
            {Array.from({ length: Math.min(LINE_COUNTS[i], byEvent ? 4 : 3) }, (_, j) => (
              <div key={j} className={`flex items-center justify-between gap-3 ${byEvent ? "py-1" : "py-0.5"}`}>
                {byEvent ? (
                  <Skeleton className={`h-3.5 ${NAME_WIDTHS[(i + j + 3) % NAME_WIDTHS.length]}`} />
                ) : (
                  <div className="flex items-center gap-2">
                    <Skeleton className="h-5 w-5 shrink-0 rounded-full" />
                    <Skeleton className="h-3.5 w-16" />
                  </div>
                )}
                <Skeleton className="h-3.5 w-20" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

/** The Nationals page while loading, in the layout (and grouping, when known) it will open in. */
export default function QualifiersSkeleton({ layout, byEvent = false }: { layout: ListLayout; byEvent?: boolean }) {
  return (
    <>
      <ToolbarSkeleton />
      {/* JumpRail's JUMP_RAIL_LAYOUT_CLASS (a client module's exports aren't values here): A–Z by
          athlete, event numbers by event. */}
      <div className="jump-rail-layout">
        <div className="min-w-0 flex-1">
          {layout === "list" ? <ListSkeleton byEvent={byEvent} /> : <GallerySkeleton byEvent={byEvent} />}
        </div>
        <RailSkeleton count={byEvent ? 20 : 26} />
      </div>
    </>
  )
}
