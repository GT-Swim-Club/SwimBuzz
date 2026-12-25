import { useLocalSearchParams } from "expo-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import type { MeetSummary } from "@swimbuzz/shared"
import { ErrorBlock, Screen } from "@swimbuzz/ui"
import { PageSkeleton } from "../../../src/components/ListSkeletons"
import { MeetForm } from "../../../src/components/meet/MeetForm"
import { api } from "../../../src/lib/api"

/** Staff: a meet's name, place, dates, course and season. */
export default function EditMeetScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const queryClient = useQueryClient()
  const { data, error } = useQuery({
    queryKey: ["meet", id],
    queryFn: () => api.getMeet(id),
    enabled: Boolean(id),
  })
  // The list already has every field the form needs, so it can open filled in; not an intrasquad's setup, though.
  const listed = queryClient.getQueryData<MeetSummary[]>(["meets"])?.find((item) => item.id === id)
  const meet: MeetSummary | undefined = data ?? (listed?.unofficial ? undefined : listed)

  if (meet) return <MeetForm key={meet.id} meet={meet} />
  return (
    <Screen>
      {error ? <ErrorBlock message={error.message} /> : <PageSkeleton label="Loading meet" />}
    </Screen>
  )
}
