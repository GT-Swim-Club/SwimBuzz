import { useState } from "react"
import { Alert } from "react-native"
import { useRouter } from "expo-router"
import { useQueryClient } from "@tanstack/react-query"
import type { AthleteSummary, PracticeSummary } from "@swimbuzz/shared"
import { formToBody, practiceToForm } from "../components/practices/editor/practice-form"
import { api } from "./api"

/** What a page and a list row's long-press menu both do to an item, with the same questions first. */

const message = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong")

type Progress = {
  onStart?: () => void
  /** Once it's gone from the server. */
  onDone?: () => void
  onError?: () => void
}

export function useMeetActions() {
  const queryClient = useQueryClient()

  function confirmDelete(meetId: string, { onStart, onDone, onError }: Progress = {}) {
    async function remove(deleteSwims: boolean) {
      onStart?.()
      try {
        await api.deleteMeet(meetId, deleteSwims)
        await queryClient.invalidateQueries()
        onDone?.()
      } catch (err) {
        Alert.alert("Could not delete meet", message(err))
        onError?.()
      }
    }
    Alert.alert("Move meet to Trash?", "You can restore it from Trash later.", [
      { text: "Cancel", style: "cancel" },
      { text: "Meet only (keep swims)", style: "destructive", onPress: () => void remove(false) },
      { text: "Meet and swims", style: "destructive", onPress: () => void remove(true) },
    ])
  }

  return { confirmDelete }
}

export function usePracticeActions() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [duplicating, setDuplicating] = useState(false)

  const edit = (practiceId: string) => router.push(`/practice-editor?id=${encodeURIComponent(practiceId)}`)

  /** Web's Duplicate: a draft dated today, opened in the editor. */
  async function duplicate(practiceId: string) {
    if (duplicating) return
    setDuplicating(true)
    try {
      const copy = await api.duplicatePractice(practiceId)
      void queryClient.invalidateQueries({ queryKey: ["practices"] })
      // Open the copy's page under its editor, so Done lands on the copy (like web), not here.
      router.push(`/practices/${copy.id}`)
      edit(copy.id)
    } catch (err) {
      Alert.alert("Could not copy practice", message(err))
    } finally {
      setDuplicating(false)
    }
  }

  function confirmPublish(practiceId: string, next: boolean) {
    async function save() {
      try {
        // The list only has a summary; saving needs the whole practice.
        const practice = await api.getPractice(practiceId)
        await api.updatePractice(practiceId, formToBody(practiceToForm(practice), next))
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["practices"] }),
          queryClient.invalidateQueries({ queryKey: ["practice", practiceId] }),
        ])
      } catch (err) {
        Alert.alert(next ? "Could not publish" : "Could not unpublish", message(err))
      }
    }
    Alert.alert(
      next ? "Publish practice?" : "Unpublish practice?",
      next
        ? "Athletes will be able to see it and get a notification."
        : "Athletes won't see it until you publish it again.",
      [
        { text: "Cancel", style: "cancel" },
        { text: next ? "Publish" : "Unpublish", onPress: () => void save() },
      ]
    )
  }

  function confirmDelete(practiceId: string, isPrivate: boolean, { onStart, onDone, onError }: Progress = {}) {
    async function remove() {
      onStart?.()
      try {
        await api.deletePractice(practiceId)
        // Drop it from the list now; a refetch alone sometimes left it showing until relaunch.
        queryClient.setQueryData<PracticeSummary[]>(["practices"], (old) =>
          old?.filter((item) => item.id !== practiceId && item.slug !== practiceId)
        )
        void queryClient.invalidateQueries({ queryKey: ["practices"] })
        void queryClient.invalidateQueries({ queryKey: ["recently-deleted"] })
        onDone?.()
      } catch (err) {
        Alert.alert("Could not delete practice", message(err))
        onError?.()
      }
    }
    Alert.alert(
      isPrivate ? "Delete practice?" : "Move practice to Trash?",
      isPrivate
        ? "Private practices skip Trash, so this can't be undone."
        : "You can restore it from Trash for 30 days.",
      [
        { text: "Cancel", style: "cancel" },
        { text: isPrivate ? "Delete" : "Move to Trash", style: "destructive", onPress: () => void remove() },
      ]
    )
  }

  return { edit, duplicate, duplicating, confirmPublish, confirmDelete }
}

export function useAthleteActions() {
  const queryClient = useQueryClient()

  async function requestImport(athleteId: string) {
    try {
      await api.requestTimesImport(athleteId)
      Alert.alert("Requested", "Times import request sent to coaches.")
    } catch (err) {
      Alert.alert("Could not request import", message(err))
    }
  }

  /** Off one season's roster; their swims and other seasons stay. */
  function confirmRemoveFromSeason(athlete: AthleteSummary, name: string, season: string, seasonLabel: string) {
    async function remove() {
      try {
        await api.removeAthleteSeasons(athlete.id, [season])
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["athletes"] }),
          queryClient.invalidateQueries({ queryKey: ["athlete", athlete.id] }),
        ])
      } catch (err) {
        Alert.alert("Could not remove from season", message(err))
      }
    }
    Alert.alert(`Remove ${name} from ${seasonLabel}?`, "Their swims and other seasons stay.", [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => void remove() },
    ])
  }

  function confirmDelete(athleteId: string, seasonCount: number, { onStart, onDone, onError }: Progress = {}) {
    async function remove() {
      onStart?.()
      try {
        await api.deleteAthlete(athleteId)
        void queryClient.invalidateQueries({ queryKey: ["athletes"] })
        onDone?.()
      } catch (err) {
        Alert.alert("Could not delete athlete", message(err))
        onError?.()
      }
    }
    Alert.alert(
      "Delete athlete?",
      seasonCount > 1
        ? "This permanently removes the athlete and their swims from every season."
        : "This permanently removes the athlete and their swims.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: () => void remove() },
      ]
    )
  }

  return { requestImport, confirmRemoveFromSeason, confirmDelete }
}
