import { Platform } from "react-native"
import * as Haptics from "expo-haptics"

/** The light tick of moving from one choice to the next, as on the phone's own pickers. */
export function selectionTick() {
  const tick =
    Platform.OS === "android"
      ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Segment_Tick)
      : Haptics.selectionAsync()
  tick.catch(() => {})
}
