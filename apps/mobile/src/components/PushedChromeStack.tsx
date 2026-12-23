import { Stack, type Href } from "expo-router"
import { useAppHeaderOptions } from "./AppHeader"
import { ScreenBackButton } from "./ScreenBackButton"

/**
 * Root-level pushed pages (Settings, Notifications). They draw their own collapsing header
 * (CollapsingTabHeader with `back`), so the native bar is hidden; its options stay as the fallback
 * look for any screen that turns it back on.
 */
export function PushedChromeStack({ fallbackHref }: { fallbackHref?: Href } = {}) {
  const appHeaderOptions = useAppHeaderOptions()
  return (
    <Stack
      screenOptions={{
        ...appHeaderOptions,
        headerShown: false,
        headerBackVisible: false,
        headerLeft: () => <ScreenBackButton fallbackHref={fallbackHref} />,
      }}
    />
  )
}
