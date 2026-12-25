import { Skeleton } from "@/components/ui/Skeleton"

const strokeGroups = [5, 3, 3, 3, 2]
const meetGroups = [5, 3]

export default function Loading() {
  return (
    <main className="flex flex-col gap-6" aria-busy="true" aria-label="Loading athlete">
      <div>
        <Skeleton className="h-5 w-16" />
        {/* Mirrors the header: on phones the avatar and name, with year · age · gender and the actions sharing the
            line under them; from sm a grid with the avatar beside the name and that line, actions at the right. */}
        <div className="mt-1 flex flex-wrap items-center gap-y-2 sm:grid sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-5 sm:gap-y-0">
          <Skeleton className="size-14 shrink-0 rounded-full max-sm:mr-4 sm:col-start-1 sm:row-span-2 sm:row-start-1 sm:size-20" />
          <div className="min-w-0 max-sm:max-w-[calc(100%-4.5rem)] sm:col-start-2 sm:row-start-1 sm:self-end">
            <Skeleton className="h-9 w-48 max-w-full sm:w-56" />
          </div>
          <div className="flex items-center gap-3 max-sm:basis-full sm:contents">
            <div className="space-y-1 max-sm:flex-1 sm:col-start-2 sm:row-start-2 sm:mt-2 sm:self-start">
              <Skeleton className="h-4 w-32 sm:h-5 sm:w-40" />
            </div>
            <div className="flex gap-2 sm:col-start-3 sm:row-span-2 sm:row-start-1 sm:justify-self-end">
              <Skeleton className="h-9 w-9 rounded-lg" />
              <Skeleton className="h-9 w-9 rounded-lg" />
              <Skeleton className="h-9 w-9 rounded-lg" />
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-start">
        <div className="flex w-[340px] shrink-0 flex-col max-[900px]:w-full">
          <div className="mb-1.5 flex min-h-[34px] items-center">
            <Skeleton className="h-4 w-32" />
          </div>
          <div className="rounded-xl border border-border-secondary bg-background pb-2.5 pt-3.5 shadow-xs">
            <div className="px-3 pb-2">
              <Skeleton className="h-9 w-full rounded-lg" />
            </div>
            {strokeGroups.map((rows, gi) => (
              <div key={gi} className="pt-[3px]">
                {gi > 0 && <span aria-hidden className="mx-3 mb-[3px] block h-px bg-border-secondary" />}
                {[...Array(rows)].map((_, i) => (
                  <div key={i} className="mx-1.5 flex items-center justify-between gap-3 px-3 py-2.5">
                    <Skeleton className="h-4 w-20" />
                    <Skeleton className="h-4 w-14" />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>

        <div aria-hidden className="flex w-6 shrink-0 justify-center self-stretch max-[900px]:hidden">
          <span className="w-px bg-border" />
        </div>

        <div className="flex min-w-0 flex-[1_1_480px] flex-col gap-1.5 pl-2 max-[900px]:mt-8 max-[900px]:pl-0">
          <div className="flex min-h-[34px] items-center justify-between gap-3">
            <Skeleton className="h-4 w-20" />
            <div className="flex gap-3">
              <Skeleton className="h-[34px] w-[34px] rounded-lg" />
              <Skeleton className="h-[34px] w-[34px] rounded-lg" />
            </div>
          </div>
          <div className="overflow-hidden rounded-xl border border-border-secondary bg-background">
            {meetGroups.map((rows, gi) => (
              <div key={gi} className={gi > 0 ? "border-t border-border-secondary" : ""}>
                <div className="space-y-1.5 px-4 pb-2.5 pt-3.5">
                  <Skeleton className="h-5 w-2/3" />
                  <Skeleton className="h-3 w-28" />
                </div>
                {[...Array(rows)].map((_, i) => (
                  <div key={i} className="flex items-center justify-between gap-3 border-t border-border-secondary px-4 py-3.5">
                    <Skeleton className="h-4 w-32" />
                    <div className="flex gap-6">
                      <Skeleton className="h-4 w-14" />
                      <Skeleton className="h-4 w-10 max-[600px]:hidden" />
                      <Skeleton className="h-4 w-24 max-[600px]:hidden" />
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </main>
  )
}
