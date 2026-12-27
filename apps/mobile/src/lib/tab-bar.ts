import { Platform } from "react-native"
import { requireOptionalNativeModule } from "expo"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { spacing } from "@swimbuzz/tokens"

/** Native tab bar height excluding the home indicator / system nav bar. */
const NATIVE_TAB_BAR_HEIGHT = Platform.OS === "android" ? 56 : 49

/** Extra scroll padding so last rows clear the floating native tab bar. */
export function useTabBarScrollPadding() {
  const insets = useSafeAreaInsets()
  return NATIVE_TAB_BAR_HEIGHT + insets.bottom + spacing.md
}

/** iOS only (modules/tab-bar-shrink); null on Android and in builds from before it was added. */
const TabBarShrink = requireOptionalNativeModule<{ setShrunk: (shrunk: boolean) => Promise<void> }>("TabBarShrink")
let shrunk = false

/** Shrinks the tab bar to its icons, or brings the names back. Driven by useCollapsingHeader. */
export function setTabBarShrunk(next: boolean) {
  if (next === shrunk) return
  shrunk = next
  void TabBarShrink?.setShrunk(next)
}
