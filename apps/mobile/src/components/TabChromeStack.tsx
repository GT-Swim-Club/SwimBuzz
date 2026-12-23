import { Stack, type Href } from "expo-router"
import { HeaderTitle, useTabChromeHeaderOptions } from "./AppHeader"
import { ScreenBackButton } from "./ScreenBackButton"

export function TabChromeStack({
  backScreens = [],
}: {
  /**
   * Pushed screens. They draw their own collapsing header (CollapsingTabHeader with `back`), so the
   * native one is hidden — except `fixedHeader` screens (forms), which keep the native bar so it
   * doesn't move while typing. `edgeSwipeBack` limits swiping back to the screen's left edge (iOS 26
   * takes it from anywhere), for pages where a sideways drag does something else.
   */
  backScreens?: {
    name: string
    fallbackHref: Href
    fixedHeader?: boolean
    /** The page's name in the bar, for a `fixedHeader` screen (the others name themselves). */
    title?: string
    edgeSwipeBack?: boolean
  }[]
}) {
  const screenOptions = useTabChromeHeaderOptions()
  return (
    <Stack screenOptions={screenOptions}>
      {/* Tab home screens draw their own collapsing glass header (CollapsingTabHeader). */}
      <Stack.Screen name="index" options={{ headerShown: false }} />
      {backScreens.map((screen) => (
        <Stack.Screen
          key={screen.name}
          name={screen.name}
          options={
            screen.fixedHeader
              ? {
                  headerLeft: () => <ScreenBackButton fallbackHref={screen.fallbackHref} />,
                  headerTitle: () => <HeaderTitle>{screen.title ?? ""}</HeaderTitle>,
                }
              : { headerShown: false, ...(screen.edgeSwipeBack ? { fullScreenGestureEnabled: false } : {}) }
          }
        />
      ))}
    </Stack>
  )
}
