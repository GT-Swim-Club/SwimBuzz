import { isLiquidGlassAvailable } from "expo-glass-effect"
import { useHeaderHeight } from "expo-router/react-navigation"

/**
 * For the pushed forms that keep the native header (New meet, New athlete, Import sheet); other
 * pushed pages draw CollapsingTabHeader instead.
 *
 * Pushed pages sit under a transparent native header on iOS 26 (see useAppHeaderOptions), so
 * content can scroll beneath it and get the Liquid Glass scroll-edge blur.
 * - `scrollProps`: spread on the page's main ScrollView / FlatList; iOS insets it below the header.
 * - `top`: padding for content that doesn't scroll (loading states, fixed rows).
 * Elsewhere the header is solid and takes its own space, so both are no-ops.
 */
export function usePushedHeaderInsets() {
  const glass = isLiquidGlassAvailable()
  const headerHeight = useHeaderHeight()
  return {
    scrollProps: glass ? { contentInsetAdjustmentBehavior: "automatic" as const } : {},
    top: glass ? headerHeight : 0,
  }
}
