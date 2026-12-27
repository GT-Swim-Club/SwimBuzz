import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactElement, type ReactNode } from "react"
import {
  Animated,
  Easing,
  Platform,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type ViewProps,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native"
import { BlurView } from "expo-blur"
import { LinearGradient } from "expo-linear-gradient"
import RNMaskedView from "@react-native-masked-view/masked-view"
import { isLiquidGlassAvailable } from "expo-glass-effect"
import { useFocusEffect, type Href } from "expo-router"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { ScrollView, usePalette, withAlpha } from "@swimbuzz/ui"
import { GlassBubble } from "./GlassBubble"
import { HeaderAlertsButton, HeaderTitle } from "./AppHeader"
import { ScreenBackButton } from "./ScreenBackButton"

/**
 * The package's types resolve against the root workspace's React types, not mobile's, so TS
 * rejects it as a JSX element; re-declare its props here.
 */
const MaskedView = RNMaskedView as unknown as ComponentType<ViewProps & { maskElement: ReactElement }>

/** Scroll containers that accept the native-driven `scrollProps.onScroll`. */
export const AnimatedScrollView = Animated.createAnimatedComponent(ScrollView)
export const AnimatedFlatList = Animated.FlatList

/** The title row (iOS's standard bar height). */
const BRAND_ROW_HEIGHT = 44
/** Room below the band's clip for the bubbles' soft shadow, which otherwise ends in a hard line. */
const BUBBLE_SHADOW = 20
/** Space between the band and the first content. */
const CONTENT_GAP = spacing.sm

/** Scrolling down this far shrinks the tab bar to its icons. */
const SHRINK_DISTANCE = 24
/** Scrolling up this far within FLICK_WINDOW_MS (a quick flick) brings the band back. */
const FLICK_DISTANCE = 70
const FLICK_WINDOW_MS = 150
/** Or a slow, steady scroll up this far in one go. */
const SLOW_REVEAL_DISTANCE = 220
const REVEAL_MS = 220

type ScrollHandler = (event: NativeSyntheticEvent<NativeScrollEvent>) => void

export type CollapsingHeader = {
  /** Pass to the screen's ScrollView / FlatList (Animated versions). */
  scrollProps: {
    onScroll: ScrollHandler
    scrollEventThrottle: number
    contentInset?: { top: number }
    contentOffset?: { x: number; y: number }
    scrollIndicatorInsets?: { top: number }
    automaticallyAdjustContentInsets?: boolean
    onLayout: (event: LayoutChangeEvent) => void
  }
  /** Space the first content needs on Android (iOS uses contentInset instead): add as paddingTop. */
  paddingTop: number
  /** Where a RefreshControl's spinner should sit (Android; iOS follows contentInset). */
  progressViewOffset: number
  /** The scroll offset at rest (iOS: -contentInset.top; Android: 0). */
  restOffset: number
  /** Content area height below the band — for content that fills the screen (practices week). */
  fillHeight: number
  header: {
    translateY: Animated.AnimatedInterpolation<number>
    surfaceTranslateY: Animated.AnimatedInterpolation<number>
    contentOpacity: Animated.AnimatedInterpolation<number>
    /** With `largeTitle`: fades the bar's copy of the name in. */
    titleOpacity: Animated.AnimatedMultiplication | null
    scrolled: boolean
    bandHeight: number
  }
}

/**
 * Instagram-style chrome for a tab's home screen: the title row floats over the
 * content and slides away while scrolling down. Like Instagram, it comes back only on a deliberate scroll up (a quick flick, or a long steady scroll), not the
 * moment the direction changes; near the top it simply rides with the content. At the top the band is the page color with no line; once content is under it,
 * it blurs what's behind (iOS 26, a thin system material) or, elsewhere, stays solid page color
 * with a hairline.
 *
 * Only the title row: a page's search and filters are part of its content (TabToolbar), so they're
 *
 * It also shrinks the tab bar to its icons on the way down, and brings it back with the same scroll up.
 * at the top of the page and nowhere else.
 */
export function useCollapsingHeader({
  largeTitle = false,
  onScroll: onScrollListener,
}: {
  /**
   * For a page that opens with its name in big (a meet, an athlete): the bar shows the
   * name itself only once the big one has scrolled under it, like iOS's large titles.
   */
  largeTitle?: boolean
  /** Also told about every scroll (the header owns the ScrollView's onScroll). */
  onScroll?: ScrollHandler
} = {}): CollapsingHeader {
  const insets = useSafeAreaInsets()
  const bandHeight = BRAND_ROW_HEIGHT
  const topInset = insets.top + bandHeight + CONTENT_GAP
  const ios = Platform.OS === "ios"

  // Raw content offset (native driven). iOS rests at -contentInset.top, so shift it to 0.
  const scrollY = useRef(new Animated.Value(ios ? -topInset : 0)).current
  const [scrolled, setScrolled] = useState(false)
  const [frameHeight, setFrameHeight] = useState(0)

  /**
   * The offset the band hides relative to (JS-owned; see the scroll listener). 0 = "hidden mode":
   * the band only shows near the top, riding with the content. Set near the current offset after
   * a reveal, so scrolling back down slides it away again from there.
   */
  const anchor = useRef(new Animated.Value(0)).current
  /** How far the band has slid away, 0 (shown) … bandHeight (hidden). */
  const hidden = useMemo(() => {
    // Ignore pull-to-refresh / bounce past the top. Value + 0 on Android keeps both branches the
    // same node type.
    const fromRest = Animated.add(scrollY, ios ? topInset : 0)
    return Animated.subtract(fromRest, anchor).interpolate({
      inputRange: [0, bandHeight],
      outputRange: [0, bandHeight],
      extrapolate: "clamp",
    })
  }, [anchor, bandHeight, ios, scrollY, topInset])
  const translateY = useMemo(
    () => hidden.interpolate({ inputRange: [0, bandHeight], outputRange: [0, -bandHeight], extrapolate: "clamp" }),
    [bandHeight, hidden]
  )
  // The blur only ever moves by the title row, so with the band hidden it still covers the status bar.
  const surfaceTranslateY = useMemo(
    () =>
      hidden.interpolate({
        inputRange: [0, bandHeight],
        outputRange: [0, -bandHeight],
        extrapolate: "clamp",
      }),
    [bandHeight, hidden]
  )
  // The title fades as it slides, so nothing shows through the glass status strip.
  const contentOpacity = useMemo(
    () => hidden.interpolate({ inputRange: [0, bandHeight * 0.7], outputRange: [1, 0], extrapolate: "clamp" }),
    [bandHeight, hidden]
  )

  const scrolledRef = useRef(false)
  const listenerRef = useRef(onScrollListener)
  listenerRef.current = onScrollListener
  // With a big title, the bar's copy also waits until that one has scrolled under it.
  const titleOpacity = useMemo(
    () =>
      largeTitle
        ? Animated.multiply(
            contentOpacity,
            Animated.add(scrollY, ios ? topInset : 0).interpolate({
              inputRange: LARGE_TITLE_FADE,
              outputRange: [0, 1],
              extrapolate: "clamp",
            })
          )
        : null,
    [contentOpacity, ios, largeTitle, scrollY, topInset]
  )

  // JS mirror of `anchor`, plus what the reveal gesture needs.
  const motion = useRef({
    anchor: 0,
    animating: false,
    lastY: 0,
    upTravel: 0,
    samples: [] as { t: number; y: number }[],
  }).current

    downTravel: 0,
  const onScroll = useMemo<ScrollHandler>(() => {
    const setAnchor = (value: number) => {
      motion.anchor = value
  // The tab bar starts full on every page; a page left mid-scroll no longer moves it.
  const focused = useRef(false)
  useFocusEffect(
    useCallback(() => {
      focused.current = true
      setTabBarShrunk(false)
      return () => {
        focused.current = false
      }
    }, [])
  )

      anchor.setValue(value)
    }
    const reveal = (y: number) => {
      // Start from where it is (fully hidden), then slide it in.
      motion.animating = true
      anchor.setValue(y - bandHeight)
      motion.anchor = y
      Animated.timing(anchor, {
        toValue: y,
        duration: REVEAL_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(() => {
        motion.animating = false
        if (motion.lastY < motion.anchor) setAnchor(Math.max(0, motion.lastY))
      })
    }
    return Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
      useNativeDriver: true,
      listener: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        listenerRef.current?.(event)
        const y = event.nativeEvent.contentOffset.y + (ios ? topInset : 0)
        const next = y > 4
        if (next !== scrolledRef.current) {
          scrolledRef.current = next
          setScrolled(next)
        }

        const dy = y - motion.lastY
        motion.lastY = y
        const now = Date.now()
        motion.samples.push({ t: now, y })
        while (motion.samples.length > 1 && now - motion.samples[0].t > FLICK_WINDOW_MS) motion.samples.shift()
        motion.upTravel = dy < 0 ? motion.upTravel - dy : 0
        if (motion.animating) return

        if (motion.anchor > 0) {
        motion.downTravel = dy > 0 ? motion.downTravel + dy : 0

        // A quick flick up, or a long scroll up. Springing back from past the bottom of the list
        // moves up fast too, so that doesn't count.
        const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent
        const scrolledBackUp =
          dy < 0 &&
          contentOffset.y < contentSize.height - layoutMeasurement.height - 1 &&
          (motion.samples[0].y - y >= FLICK_DISTANCE || motion.upTravel >= SLOW_REVEAL_DISTANCE)
        if (focused.current) {
          if (y <= bandHeight || scrolledBackUp) setTabBarShrunk(false)
          else if (motion.downTravel >= SHRINK_DISTANCE) setTabBarShrunk(true)
        }

          // Revealed: scrolling up keeps it fully shown (the anchor follows); scrolling down
          // slides it away, and once it's fully gone it goes back to hidden mode, with no jump.
          if (y < motion.anchor) setAnchor(Math.max(0, y))
          else if (y - motion.anchor >= bandHeight) setAnchor(0)
          return
        }
        // Hidden mode: only a deliberate scroll up brings it back.
        if (y > bandHeight && scrolledBackUp) {
          motion.upTravel = 0
          motion.samples = []
          reveal(y)
        }
      },
    }) as unknown as ScrollHandler
  }, [anchor, bandHeight, ios, motion, scrollY, topInset])

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    setFrameHeight(event.nativeEvent.layout.height)
  }, [])

  return {
    scrollProps: ios
      ? {
          onScroll,
          scrollEventThrottle: 16,
          contentInset: { top: topInset },
          contentOffset: { x: 0, y: -topInset },
          scrollIndicatorInsets: { top: topInset },
          automaticallyAdjustContentInsets: false,
          onLayout,
        }
      : { onScroll, scrollEventThrottle: 16, onLayout },
    paddingTop: ios ? 0 : topInset,
    restOffset: ios ? -topInset : 0,
    progressViewOffset: topInset,
    fillHeight: Math.max(0, frameHeight - topInset),
    header: { translateY, surfaceTranslateY, contentOpacity, titleOpacity, scrolled, bandHeight },
  }
}

/**
 * The floating band. Render it last inside the screen so it draws over the content.
 *
 * Pushed pages pass `back`: a back button on the left, and on iOS 26 the back button sits in a
 * Liquid Glass bubble like the native header's.
 */
export function CollapsingTabHeader({
  header,
  title,
  back,
  alerts = false,
  leftAction,
  rightAction,
  rightPrimary,
}: {
  header: CollapsingHeader["header"]
  /** The page's name ("Roster"); with `largeTitle`, the same one the page shows in big. */
  title: string
  /** Show a back button; `fallbackHref` is where it goes when there's no history (deep links). */
  back?: { fallbackHref?: Href }
  /** Show the notifications bell (the You tab only). */
  alerts?: boolean
  /** The page's own buttons in the top corners (ToolbarButton's `header` variant); `back` and `alerts` win their side. */
  leftAction?: ReactNode
  rightAction?: ReactNode
  /** The page's main button (New, Edit), last on the right in gold glass (`headerPrimary`). */
  rightPrimary?: ReactNode
}) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const insets = useSafeAreaInsets()
  const glass = isLiquidGlassAvailable()
  const { translateY, surfaceTranslateY, contentOpacity, titleOpacity, scrolled, bandHeight } = header
  // Both sides are at least as wide as the wider one's buttons, so a long title is cut short
  // between them and still centered.
  const [buttonWidths, setButtonWidths] = useState({ left: 0, right: 0 })
  const sideWidth = { minWidth: Math.max(buttonWidths.left, buttonWidths.right) }
  const measure = (side: "left" | "right") => (event: LayoutChangeEvent) => {
    const { width } = event.nativeEvent.layout
    setButtonWidths((prev) => (prev[side] === width ? prev : { ...prev, [side]: width }))
  }
  const chromeHeight = insets.top + bandHeight
  // Glass can't be faded (it renders wrong under opacity), so bubbles only slide and get clipped
  // at the status bar line; everything else also fades as it goes.
  const fade = { opacity: contentOpacity }

  const left = back ? <ScreenBackButton fallbackHref={back.fallbackHref} /> : leftAction
  const right = alerts ? <HeaderAlertsButton /> : rightAction

  return (
    <View pointerEvents="box-none" style={styles.root}>
      {glass ? (
        <Animated.View pointerEvents="none" style={[styles.surface, { transform: [{ translateY: surfaceTranslateY }] }]}>
          {/* Fades out just below the title: only the status bar and title row blur what's behind. */}
          <EdgeBlur height={insets.top + BLUR_BOTTOM} scrolled={scrolled} />
        </Animated.View>
      ) : (
        <Animated.View pointerEvents="none" style={[styles.surface, { transform: [{ translateY }] }]}>
          <View style={[styles.solid, { height: chromeHeight }, scrolled && styles.solidScrolled]} />
        </Animated.View>
      )}
      {/* The band slides up inside a clip that starts under the status bar, so it disappears there. */}
      <View pointerEvents="box-none" style={[styles.band, { height: bandHeight + BUBBLE_SHADOW, top: insets.top }]}>
        <Animated.View pointerEvents="box-none" style={{ transform: [{ translateY }] }}>
          <View pointerEvents="box-none" style={styles.brandRow}>
            <Animated.View pointerEvents="box-none" style={[styles.side, sideWidth, !glass && fade]}>
              <View onLayout={measure("left")} style={styles.buttons}>
                {left ? glass ? <GlassBubble>{left}</GlassBubble> : left : null}
              </View>
            </Animated.View>
            <Animated.View style={[styles.title, titleOpacity ? { opacity: titleOpacity } : fade]}>
              <HeaderTitle>{title}</HeaderTitle>
            </Animated.View>
            <Animated.View pointerEvents="box-none" style={[styles.side, styles.sideRight, sideWidth, !glass && fade]}>
              <View onLayout={measure("right")} style={styles.buttons}>
                {right ? glass ? <GlassBubble>{right}</GlassBubble> : right : null}
                {rightPrimary ? glass ? <GlassBubble gold>{rightPrimary}</GlassBubble> : rightPrimary : null}
              </View>
            </Animated.View>
          </View>
        </Animated.View>
      </View>
    </View>
  )
}

/** How far a big title has scrolled as its small copy in the bar fades in: about when it's gone under. */
const LARGE_TITLE_FADE = [78, 96]
/** Where the blur's fade is measured from: 6pt above the 44pt row's bottom, just under the title. */
const TITLE_BOTTOM = (BRAND_ROW_HEIGHT + 32) / 2
/** The blur reaches a little past the title's bottom before it's fully gone. */
const BLUR_BOTTOM = TITLE_BOTTOM + 14
/**
 * How much of the blur, measured up from its bottom, fades out. Starts near the title's middle so
 * it keeps nearly full backing and the fade happens mostly below it.
 */
const FADE_HEIGHT = 36
/** Stops along the fade's mask, enough for a smooth curve. */
const FADE_STOPS = 12
/** A gentle blur: content behind stays recognizable, just softened. */
const BLUR_INTENSITY = 10
/**
 * A wash of the page color over the blur (faded by the same mask), like iOS's own scroll-edge
 * effect: keeps the title readable over busy text without blurring harder.
 */
const SCRIM_OPACITY = 0.7

/** Smoothstep: flat at both ends, so the fade has no corner where it begins or ends. */
function smoothFade(t: number) {
  return t * t * (3 - 2 * t)
}

/**
 * Instagram / iOS 26 style: no bar background — the page's own content blurs as it slides under
 * the status bar and title, easing off to nothing just below the title, so there's no block or edge.
 * Only shown once content is underneath. One BlurView faded by a gradient mask: a single blur
 * layer (stacked strips each blurred their own rectangle and shimmered while scrolling). The mask
 * only reads alpha, so its color is just the palette's text color at varying opacity.
 */
function EdgeBlur({ height, scrolled }: { height: number; scrolled: boolean }) {
  const c = usePalette()
  const shown = useRef(new Animated.Value(scrolled ? 1 : 0)).current
  useEffect(() => {
    Animated.timing(shown, { toValue: scrolled ? 1 : 0, duration: 180, useNativeDriver: true }).start()
  }, [scrolled, shown])
  const mask = useMemo(() => {
    const fadeStart = Math.max(0, 1 - FADE_HEIGHT / height)
    const colors = [withAlpha(c.text, 1)]
    const locations = [0]
    for (let i = 0; i <= FADE_STOPS; i++) {
      const t = i / FADE_STOPS
      colors.push(withAlpha(c.text, 1 - smoothFade(t)))
      locations.push(fadeStart + (1 - fadeStart) * t)
    }
    return { colors: colors as [string, string, ...string[]], locations: locations as [number, number, ...number[]] }
  }, [c.text, height])
  return (
    <Animated.View style={{ height, opacity: shown }}>
      <MaskedView
        style={StyleSheet.absoluteFill}
        maskElement={
          <LinearGradient colors={mask.colors} locations={mask.locations} style={StyleSheet.absoluteFill} />
        }
      >
        <BlurView intensity={BLUR_INTENSITY} tint="systemUltraThinMaterial" style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(c.bgContainer, SCRIM_OPACITY) }]} />
      </MaskedView>
    </Animated.View>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    root: { left: 0, position: "absolute", right: 0, top: 0 },
    band: { left: 0, overflow: "hidden", position: "absolute", right: 0 },
    surface: { left: 0, position: "absolute", right: 0, top: 0 },
    brandRow: {
      alignItems: "center",
      flexDirection: "row",
      height: BRAND_ROW_HEIGHT,
      justifyContent: "space-between",
      paddingHorizontal: spacing.md,
    },
    // Equal sides keep the title centered however many buttons each has.
    side: { flexBasis: 0, flexDirection: "row", flexGrow: 1, flexShrink: 0, justifyContent: "flex-start" },
    buttons: { alignItems: "center", flexDirection: "row", gap: spacing.xs },
    title: { flexShrink: 1, paddingHorizontal: spacing.xs },
    sideRight: { justifyContent: "flex-end" },
    solid: { backgroundColor: c.bgContainer, width: "100%" },
    solidScrolled: { borderBottomColor: c.border, borderBottomWidth: StyleSheet.hairlineWidth },
  })
}

