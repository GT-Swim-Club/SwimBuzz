import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { isStaffUi } from "@/lib/athlete/athlete-view-server"
import { getSession } from "@/lib/auth/session"
import { practicePath } from "@/lib/slug"
import { PRIVATE_PRACTICES_ENABLED } from "@swimbuzz/shared"
import { practiceListWhere } from "@/lib/practice/practice-access"
import PracticeDetailLoader from "./PracticeDetailLoader"
import ReplaceUrl from "./ReplaceUrl"
import Link from "next/link"
import { AppIcon } from "@/components/ui/AppIcon"

// Bare /practices has no practice of its own, so it shows the most recently
// started practice. It renders that practice in place (then swaps the URL to
// its canonical path) rather than redirect()ing: the layout has already
// streamed by then, so a redirect would land client-side, revealing the
// sidebar next to an empty pane and only then loading the detail. If there
// truly are none, render the empty state here directly — PracticesSidebar
// always mounts `children`, so this is the only place it can live.
export const metadata = { title: "Practices" }

export default async function PracticesIndexPage() {
  const session = await getSession()
  if (!session) redirect("/signin?callbackUrl=/practices")

  const isCoach = await isStaffUi(session.user.role)

  const mostRecent = await prisma.practice.findFirst({
    where: practiceListWhere({ userId: session.user.id, isStaff: isCoach }),
    orderBy: [{ startsAt: "desc" }, { createdAt: "desc" }],
    select: { slug: true, id: true },
  })

  if (mostRecent) {
    const param = mostRecent.slug ?? mostRecent.id
    return (
      <>
        <ReplaceUrl path={practicePath(param)} />
        <PracticeDetailLoader param={param} />
      </>
    )
  }

  const message = isCoach
    ? "No practices yet. Create one to get started."
    : PRIVATE_PRACTICES_ENABLED
      ? "No practices posted yet. Create your own private practice to get started."
      : "No practices posted yet."
  // Fills the page down to its bottom padding: beside the sidebar the grid row sets the height;
  // on narrow screens it takes the window's height less the header (73px there) and the page's padding.
  return (
    <div className="flex min-h-[calc(100dvh-73px-2*var(--page-gutter-y))] flex-1 flex-col gap-4 md:min-h-0">
      <div className="flex flex-1 flex-col items-center justify-center gap-4 rounded-2xl border border-border-secondary bg-background px-4 py-14 text-center text-sm text-foreground-secondary">
        {message}
        {/* With nothing to list there's no practices list to open on narrow screens, so a coach gets
            the sidebar's New practice here instead (from md up the sidebar is beside this). */}
        {isCoach && (
          <Link
            href="/practices/new"
            className="inline-flex items-center gap-2 rounded-lg border border-primary bg-primary-bg px-3.5 py-2 text-sm font-medium text-accent transition-colors hover:bg-primary-bg-hover md:hidden"
          >
            <AppIcon name="plus" className="h-4 w-4" />
            New practice
          </Link>
        )}
      </div>
    </div>
  )
}
