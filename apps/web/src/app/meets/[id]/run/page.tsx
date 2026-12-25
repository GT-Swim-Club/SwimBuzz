import { notFound, redirect } from "next/navigation"
import BackLink from "@/components/ui/BackLink"
import PageLabelRegistrar from "@/components/nav/PageLabelRegistrar"
import { isStaffUi } from "@/lib/athlete/athlete-view-server"
import { getSession } from "@/lib/auth/session"
import { loadIntrasquadState } from "@/lib/intrasquad/load"
import { meetPageMetadata } from "@/lib/page-title"
import { prisma } from "@/lib/prisma"
import { isCuid, meetPath } from "@/lib/slug"
import RelayPageHeader, { relayBackLinkClass, relayEyebrowClass } from "../relays/RelayPageHeader"
import IntrasquadRun from "./IntrasquadRun"
import { isRunTab } from "@swimbuzz/shared/intrasquad"

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return meetPageMetadata((await params).id, "Run Meet")
}

export default async function RunMeetPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [{ id: param }, query, session] = await Promise.all([params, searchParams, getSession()])
  if (!session) redirect("/signin")
  const meet = await prisma.meet.findFirst({
    where: isCuid(param) ? { OR: [{ id: param }, { slug: param }] } : { slug: param },
    select: { id: true, slug: true, name: true, iconUrl: true },
  })
  if (!meet) notFound()
  const path = meetPath(meet.slug ?? meet.id)
  if (!(await isStaffUi(session.user.role))) redirect(path)
  const state = await loadIntrasquadState(meet.id)
  if (!state) redirect(path)

  return (
    <main className="flex w-full flex-col gap-6 py-2 sm:py-4">
      <PageLabelRegistrar label="Run Meet" />
      <RelayPageHeader
        meetName={meet.name}
        iconUrl={meet.iconUrl}
        back={<BackLink fallbackHref={path} fallbackLabel={meet.name} className={relayBackLinkClass} />}
        eyebrow={<span className={relayEyebrowClass}>Run Meet</span>}
      />
      <IntrasquadRun initial={state} initialTab={isRunTab(query.tab) ? query.tab : null} />
    </main>
  )
}
