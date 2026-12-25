import { NotificationType } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { formatTime } from "@/lib/utils"
import { runAfterResponse } from "@/lib/notifications/after-response"
import { meetRefKey } from "@/lib/notifications/notification-refs"
import { athleteUserIdsWithPreference, deliverNotifications } from "@/lib/notifications/notifications"
import { meetPath } from "@/lib/slug"

/** Tell a swimmer a coach changed their entry times, once the response is sent. */
export function notifyEntryTimeChanged(input: {
  meetId: string
  athleteId: string
  changed: { event: string; seedMs: number }[]
  byUserId: string
}): void {
  runAfterResponse("entry time notification", async () => {
    const [meet, recipients] = await Promise.all([
      prisma.meet.findUnique({ where: { id: input.meetId }, select: { name: true, slug: true } }),
      athleteUserIdsWithPreference([input.athleteId], "meetRosterInfo"),
    ])
    if (!meet) return
    await deliverNotifications(
      recipients
        .filter((r) => r.userId !== input.byUserId)
        .map(({ userId }) => ({
          userId,
          type: NotificationType.MEET_ROSTER_INFO,
          title: `Entry time changed: ${meet.name}`,
          body: input.changed.map((c) => `${c.event} ${formatTime(c.seedMs)}`).join(" · "),
          href: meetPath(meet.slug ?? input.meetId),
          refKey: meetRefKey(input.meetId),
        }))
    )
  })
}
