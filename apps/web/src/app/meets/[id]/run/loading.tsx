import { Skeleton } from "@/components/ui/Skeleton"

export default function Loading() {
  return (
    <main className="flex w-full flex-col gap-6 py-2 sm:py-4" aria-busy="true" aria-label="Loading meet">
      <header>
        <Skeleton className="h-4 w-16" />
        <div className="mt-1 flex items-center gap-4 sm:gap-5">
          <Skeleton className="size-14 shrink-0 rounded-xl sm:size-20" />
          <div className="min-w-0 flex-1 space-y-3">
            <Skeleton className="h-10 w-2/3 max-w-lg sm:h-12" />
            <Skeleton className="h-3.5 w-20" />
          </div>
        </div>
      </header>
      <Skeleton className="h-10 w-full max-w-xl rounded-lg" />
      <div className="overflow-hidden rounded-xl border border-border bg-background">
        {Array.from({ length: 10 }, (_, i) => (
          <div key={i} className={`flex items-center gap-3 px-4 py-3 ${i > 0 ? "border-t border-border" : ""}`}>
            <Skeleton className="size-6 rounded-full" />
            <Skeleton className="h-4 w-44" />
            <Skeleton className="ml-auto h-4 w-16" />
          </div>
        ))}
      </div>
    </main>
  )
}
