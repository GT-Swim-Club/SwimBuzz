import { useMemo, type ComponentType, type ReactElement } from "react"
import { StyleSheet, View, type ViewProps } from "react-native"
import { BlurView } from "expo-blur"
import { LinearGradient } from "expo-linear-gradient"
import RNMaskedView from "@react-native-masked-view/masked-view"
import { usePalette, withAlpha } from "@swimbuzz/ui"
import { fadeStops } from "../lib/fade"

/**
 * The package's types resolve against the root workspace's React types, not mobile's, so TS
 * rejects it as a JSX element; re-declare its props here.
 */
const MaskedView = RNMaskedView as unknown as ComponentType<ViewProps & { maskElement: ReactElement }>

/**
 * Blurs what scrolls up under it, easing off to nothing over its bottom `fadeHeight`, so there's no
 * block or edge. One BlurView faded by a gradient mask: a single blur layer (stacked strips each
 * blurred their own rectangle and shimmered while scrolling). The mask only reads alpha, so its
 * color is just the palette's text color at varying opacity.
 */
export function EdgeBlur({
  height,
  fadeHeight,
  intensity,
  scrim,
}: {
  height: number
  fadeHeight: number
  intensity: number
  /** Opacity of a wash of the page color over the blur, which keeps text on top readable. */
  scrim: number
}) {
  const c = usePalette()
  const mask = useMemo(() => {
    const fadeStart = Math.max(0, 1 - fadeHeight / height)
    const { colors, locations } = fadeStops(c.text, 1, 0)
    return {
      colors: [withAlpha(c.text, 1), ...colors] as const,
      locations: [0, ...locations.map((t) => fadeStart + (1 - fadeStart) * t)] as unknown as [number, number, ...number[]],
    }
  }, [c.text, fadeHeight, height])
  return (
    <MaskedView
      style={{ height }}
      maskElement={<LinearGradient colors={mask.colors} locations={mask.locations} style={StyleSheet.absoluteFill} />}
    >
      <BlurView intensity={intensity} tint="systemUltraThinMaterial" style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(c.bgContainer, scrim) }]} />
    </MaskedView>
  )
}
