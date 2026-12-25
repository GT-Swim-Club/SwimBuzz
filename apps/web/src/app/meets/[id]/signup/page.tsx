import { notFound, redirect } from "next/navigation"
import BackLink from "@/components/ui/BackLink"
import PageLabelRegistrar from "@/components/nav/PageLabelRegistrar"
import { getSession } from "@/lib/auth/session"
import { loadSignup } from "@/lib/intrasquad/signup"
import { meetPageMetadata } from "@/lib/page-title"
import { prisma } from "@/lib/prisma"
import { isCuid, meetPath } from "@/lib/slug"
import RelayPageHeader, { relayBackLinkClass, relayEyebrowClass } from "../relays/RelayPageHeader"
import SignupForm from "./SignupForm"

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return meetPageMetadata((await params).id, "Sign Up")
}

export default async function MeetSignupPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id: param }, session] = await Promise.all([params, getSession()])
  if (!session) redirect("/signin")
  const meet = await prisma.meet.findFirst({
    where: isCuid(param) ? { OR: [{ id: param }, { slug: param }] } : { slug: param },
    select: { id: true, slug: true, name: true, iconUrl: true, intrasquad: { select: { id: true } } },
  })
  if (!meet) notFound()
  const path = meetPath(meet.slug ?? meet.id)
  if (!meet.intrasquad) redirect(path)
  const signup = await loadSignup(meet.id, session.user.id)
  if (!signup.eligible) redirect(path)

  return (
    <main className="flex w-full flex-col gap-6 py-2 sm:py-4">
      <PageLabelRegistrar label="Sign Up" />
      <RelayPageHeader
        meetName={meet.name}
        iconUrl={meet.iconUrl}
        back={<BackLink fallbackHref={path} fallbackLabel={meet.name} className={relayBackLinkClass} />}
        eyebrow={<span className={relayEyebrowClass}>Sign Up</span>}
      />
      <SignupForm meetId={meet.id} meetHref={path} initial={signup} />
    </main>
  )
}
