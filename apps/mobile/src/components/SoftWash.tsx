import { useMemo } from "react"
import { StyleSheet, View } from "react-native"
import { LinearGradient } from "expo-linear-gradient"
import { spacing } from "@swimbuzz/tokens"
import { usePalette, withAlpha } from "@swimbuzz/ui"
import { fadeStops } from "../lib/fade"

const OPACITY = 0.55
/** How far below the content it eases out, and above it eases in unless there's less room. */
const FADE = 120

/**
 * More of the page color behind a stretch of content, so its text stands out over a page photo. It
 * runs the width of the screen (in a page with the usual side padding) and eases in and out, so it
 * has no edges. Without a photo it doesn't show.
 */
export function SoftWash({ top, height, fadeAbove = FADE }: { top: number; height: number; fadeAbove?: number }) {
  const c = usePalette()
  const fadeIn = useMemo(() => fadeStops(c.bgContainer, 0, OPACITY), [c.bgContainer])
  const fadeOut = useMemo(() => fadeStops(c.bgContainer, OPACITY, 0), [c.bgContainer])
  return (
    <View pointerEvents="none" style={[styles.wash, { height: height + fadeAbove + FADE, top: top - fadeAbove }]}>
      <LinearGradient {...fadeIn} style={{ height: fadeAbove }} />
      <View style={{ backgroundColor: withAlpha(c.bgContainer, OPACITY), flex: 1 }} />
      <LinearGradient {...fadeOut} style={{ height: FADE }} />
    </View>
  )
}

const styles = StyleSheet.create({
  wash: { left: -spacing.md, position: "absolute", right: -spacing.md },
})
