import { useCallback } from "react"
import { AppState } from "react-native"
import { useFocusEffect } from "expo-router"

/** Call `poll` every `ms` while the screen is showing and the app is open, and on coming back to it. */
export function usePoll(poll: () => void, ms: number) {
  useFocusEffect(
    useCallback(() => {
      const timer = setInterval(() => {
        if (AppState.currentState === "active") poll()
      }, ms)
      const sub = AppState.addEventListener("change", (state) => {
        if (state === "active") poll()
      })
      return () => {
        clearInterval(timer)
        sub.remove()
      }
    }, [poll, ms])
  )
}
