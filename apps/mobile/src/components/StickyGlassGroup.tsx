import { useMemo, useState, type ReactNode } from "react"
import { Animated, StyleSheet, View, type ViewInstance } from "react-native"
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { spacing } from "@swimbuzz/tokens"
import { usePalette, withAlpha } from "@swimbuzz/ui"
import { useThemePreference } from "../lib/theme"
import { EdgeBlur } from "./EdgeBlur"

const BAR_HEIGHT = 34
/** How solid the glass is: enough that rows passing under it don't compete with its text. */
const GLASS_TINT = 0.8
/** Rows blur out before they reach a pinned bar: from this far below it, fully by its middle. */
const BLUR_BELOW = 28
/** How far the blur reaches above the status bar's height, for when the page's header is showing. */
const BLUR_ABOVE = 64
const BLUR_INTENSITY = 30
const BLUR_SCRIM = 0.5
/** The blur comes in while the bar pushes the one before it out, so that one blurs away too. */
const BLUR_IN = BAR_HEIGHT + spacing.xs

/**
 * A run of rows under a rounded glass bar. The bar sticks below the page's floating header while its
 * own rows scroll beneath, and rows blur out as they come up to it. Must be a direct child of the
 * list that `stickyY` is measured from, in a page with the usual side padding.
 */
export function StickyGlassGroup({
  bar,
  gold = false,
  stickyY,
  viewRef,
  children,
}: {
  bar: ReactNode
  /** The viewer's own. */
  gold?: boolean
  /** How far down the list the bar sticks, as the page scrolls (it doesn't stick without it). */
  stickyY?: Animated.AnimatedSubtraction
  viewRef?: (view: ViewInstance | null) => void
  children?: ReactNode
}) {
  const c = usePalette()
  const { colorScheme } = useThemePreference()
  const glass = isLiquidGlassAvailable()
  const insets = useSafeAreaInsets()
  const [frame, setFrame] = useState({ y: 0, height: 0 })
  // The bar rides down its own group and stops at the end, where the next one takes over.
  const travel = frame.height - BAR_HEIGHT - spacing.xs
  const translateY = useMemo(
    () =>
      stickyY && travel > 0
        ? stickyY.interpolate({ inputRange: [frame.y, frame.y + travel], outputRange: [0, travel], extrapolate: "clamp" })
        : 0,
    [frame.y, stickyY, travel]
  )
  const pinned = useMemo(
    () => stickyY?.interpolate({ inputRange: [frame.y - BLUR_IN, frame.y], outputRange: [0, 1], extrapolate: "clamp" }) ?? 0,
    [frame.y, stickyY]
  )
  // It only reaches below the bar once rows have started under it, so a group's first row starts out sharp.
  const blurY = useMemo(
    () =>
      stickyY?.interpolate({ inputRange: [frame.y, frame.y + BLUR_BELOW], outputRange: [-BLUR_BELOW, 0], extrapolate: "clamp" }) ?? 0,
    [frame.y, stickyY]
  )
  const blurAbove = insets.top + BLUR_ABOVE
  const fill = gold ? c.primaryBgHover : c.bgElevated
  return (
    <View
      ref={viewRef}
      collapsable={false}
      onLayout={({ nativeEvent: { layout } }) =>
        setFrame((prev) => (prev.y === layout.y && prev.height === layout.height ? prev : { y: layout.y, height: layout.height }))
      }
      style={styles.group}
    >
      <Animated.View style={[styles.barPlace, { transform: [{ translateY }] }]}>
        <Animated.View pointerEvents="none" style={[styles.blur, { opacity: pinned, top: -blurAbove, transform: [{ translateY: glass ? blurY : 0 }] }]}>
          {glass ? (
            <EdgeBlur
              height={blurAbove + BAR_HEIGHT + BLUR_BELOW}
              fadeHeight={BAR_HEIGHT / 2 + BLUR_BELOW}
              intensity={BLUR_INTENSITY}
              scrim={BLUR_SCRIM}
            />
          ) : (
            <View style={{ backgroundColor: c.bgContainer, height: blurAbove + BAR_HEIGHT / 2 }} />
          )}
        </Animated.View>
        {glass ? (
          <GlassView
            colorScheme={colorScheme}
            tintColor={withAlpha(fill, GLASS_TINT)}
            style={[StyleSheet.absoluteFill, styles.rounded]}
          />
        ) : null}
        <View
          style={[
            StyleSheet.absoluteFill,
            styles.rounded,
            styles.rim,
            { borderColor: withAlpha(gold ? c.accent : c.text, gold ? 0.2 : 0.08) },
            !glass && { backgroundColor: fill },
          ]}
        />
        <View style={styles.bar}>{bar}</View>
      </Animated.View>
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  group: { paddingBottom: spacing.xs },
  barPlace: { height: BAR_HEIGHT, zIndex: 1 },
  bar: {
    alignItems: "center",
    flexDirection: "row",
    gap: spacing.xs,
    height: BAR_HEIGHT,
    paddingLeft: 5,
    paddingRight: 14,
  },
  blur: { left: -spacing.md, position: "absolute", right: -spacing.md },
  rim: { borderWidth: StyleSheet.hairlineWidth },
  rounded: { borderCurve: "continuous", borderRadius: 16 },
})
