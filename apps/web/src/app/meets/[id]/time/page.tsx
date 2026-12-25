import { notFound, redirect } from "next/navigation"
import BackLink from "@/components/ui/BackLink"
import PageLabelRegistrar from "@/components/nav/PageLabelRegistrar"
import { getSession } from "@/lib/auth/session"
import { loadTiming, timingIsOn } from "@/lib/intrasquad/watches"
import { meetPageMetadata } from "@/lib/page-title"
import { prisma } from "@/lib/prisma"
import { isCuid, meetPath } from "@/lib/slug"
import RelayPageHeader, { relayBackLinkClass, relayEyebrowClass } from "../relays/RelayPageHeader"
import LaneTimer from "./LaneTimer"

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return meetPageMetadata((await params).id, "Time a Lane")
}

export default async function TimeLanePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id: param }, session] = await Promise.all([params, getSession()])
  if (!session) redirect("/signin")
  const meet = await prisma.meet.findFirst({
    where: isCuid(param) ? { OR: [{ id: param }, { slug: param }] } : { slug: param },
    select: { id: true, slug: true, name: true, iconUrl: true, intrasquad: { select: { phoneTiming: true, heatSheetFinalAt: true } } },
  })
  if (!meet) notFound()
  const path = meetPath(meet.slug ?? meet.id)
  if (!timingIsOn(meet.intrasquad)) redirect(path)
  const timing = await loadTiming(meet.id, session.user.id)
  if (!timing) redirect(path)

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-2 sm:py-4">
      <PageLabelRegistrar label="Time a Lane" />
      <RelayPageHeader
        meetName={meet.name}
        iconUrl={meet.iconUrl}
        back={<BackLink fallbackHref={path} fallbackLabel={meet.name} className={relayBackLinkClass} />}
        eyebrow={<span className={relayEyebrowClass}>Time a Lane</span>}
      />
      <LaneTimer meetId={meet.id} userId={session.user.id} initial={timing} />
    </main>
  )
}
