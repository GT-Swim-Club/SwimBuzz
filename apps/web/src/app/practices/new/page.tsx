import { redirect } from "next/navigation"
import { PRIVATE_PRACTICES_ENABLED } from "@swimbuzz/shared"
import { isStaffUi } from "@/lib/athlete/athlete-view-server"
import PracticeEditor from "../PracticeEditor"
import { getSession } from "@/lib/auth/session"
import { listManagedPracticeTagNames } from "@/lib/practice/practice-tag-catalog"

export const metadata = { title: "New Practice" }

export default async function NewPracticePage() {
  const session = await getSession()
  if (!session) redirect("/signin?callbackUrl=/practices/new")

  const isCoach = await isStaffUi(session.user.role)
  if (!isCoach && !PRIVATE_PRACTICES_ENABLED) redirect("/practices")
  const availableTags = await listManagedPracticeTagNames()

  return (
    <main className="mx-auto max-w-4xl">
      <PracticeEditor availableTags={availableTags} canChooseVisibility={isCoach && PRIVATE_PRACTICES_ENABLED} />
    </main>
  )
}
