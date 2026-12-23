import {
  DarkTheme,
  DefaultTheme,
  ThemeProvider as NavigationThemeProvider,
} from "expo-router/react-navigation"
import { Stack } from "expo-router"
import { StatusBar } from "expo-status-bar"
import { useMemo } from "react"
import { GestureHandlerRootView } from "react-native-gesture-handler"
import { AuthProvider } from "../src/lib/auth"
import { PushNotificationsBridge } from "../src/components/PushNotificationsBridge"
import { QueryProvider } from "../src/lib/query"
import { ThemeProvider, useThemePreference } from "../src/lib/theme"
import { ViewPreferencesProvider } from "../src/lib/view-preferences"
import { ToastProvider, usePalette } from "@swimbuzz/ui"

function ThemedStack() {
  const { colorScheme } = useThemePreference()
  const c = usePalette()
  const navigationTheme = useMemo(
    () => ({
      ...(colorScheme === "dark" ? DarkTheme : DefaultTheme),
      dark: colorScheme === "dark",
      colors: {
        ...(colorScheme === "dark" ? DarkTheme.colors : DefaultTheme.colors),
        primary: c.primary,
        background: c.bgContainer,
        card: c.bgContainer,
        text: c.text,
        border: c.border,
        notification: c.error,
      },
    }),
    [c, colorScheme]
  )
  return (
    <NavigationThemeProvider value={navigationTheme}>
      <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: c.primaryBg },
          headerTintColor: c.primaryText,
          contentStyle: { backgroundColor: c.bgContainer },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="notifications" options={{ headerShown: false }} />
        <Stack.Screen name="settings" options={{ headerShown: false }} />
        {/* The practice editor covers the tabs, sliding in from the right like any other page. Cancel or
            Done leaves it (no swipe back), so the last change is always saved and its lock released. */}
        <Stack.Screen
          name="practice-editor"
          options={{ headerShown: false, animation: "slide_from_right", gestureEnabled: false }}
        />
      </Stack>
    </NavigationThemeProvider>
  )
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider>
        <AuthProvider>
          <QueryProvider>
            <ViewPreferencesProvider>
              <ToastProvider>
                <ThemedStack />
                <PushNotificationsBridge />
              </ToastProvider>
            </ViewPreferencesProvider>
          </QueryProvider>
        </AuthProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  )
}
