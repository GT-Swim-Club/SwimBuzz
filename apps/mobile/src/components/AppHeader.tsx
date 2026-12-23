import { useRouter } from "expo-router"
import { useMemo } from "react"
import { Image, Pressable, StyleSheet, Text, View } from "react-native"
import { useQuery } from "@tanstack/react-query"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { usePalette } from "@swimbuzz/ui"
import { isLiquidGlassAvailable } from "expo-glass-effect"
import { api } from "../lib/api"
import { useAuth } from "../lib/auth"
import { useThemePreference } from "../lib/theme"
import { Icon } from "./Icon"
import { isUnseenNotification } from "@swimbuzz/shared"

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    // Page color like web's nav bar, with no divider (the page continues into it).
    header: { backgroundColor: c.bgContainer },
    headerGlass: { backgroundColor: "transparent" },
    headerTitle: { color: c.text, fontSize: 17, fontWeight: "700" },
    titleContainer: { paddingLeft: spacing.sm },
    leftContainer: {
      justifyContent: "center",
      overflow: "visible",
    },
    rightContainer: {
      justifyContent: "center",
      overflow: "visible",
    },
    brand: { alignItems: "center", flexDirection: "row", gap: spacing.xs },
    logo: { borderRadius: 6, height: 32, width: 32 },
    brandName: {
      color: c.accent,
      fontSize: 17,
      fontWeight: "700",
      letterSpacing: -0.2,
    },
    alertWrap: {
      height: 36,
      width: 36,
    },
    alertButton: {
      alignItems: "center",
      height: 36,
      justifyContent: "center",
      width: 36,
    },
    alertBadge: {
      alignItems: "center",
      backgroundColor: c.primary,
      borderRadius: 9,
      height: 18,
      justifyContent: "center",
      minWidth: 18,
      paddingHorizontal: 4,
      position: "absolute",
      // Top-right of the 36pt bell.
      left: 18,
      top: -2,
      zIndex: 20,
    },
    alertBadgeText: {
      color: c.primaryContrast,
      fontSize: 11,
      fontWeight: "700",
      lineHeight: 13,
    },
    pressed: { opacity: 0.72 },
  })
}

/**
 * Notifications that arrived since the list was last opened; opening it clears them. Shares the
 * ["notifications"] query with the notifications screen, so what that screen writes shows here too.
 */
export function useUnseenAlertCount(): number {
  const { user } = useAuth()
  const { data } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => api.listNotifications(),
    enabled: Boolean(user),
  })
  return data?.notifications.filter(isUnseenNotification).length ?? 0
}

/** The logo and name, on the sign-in pages. */
export function HeaderBrand() {
  const c = usePalette()
  const { colorScheme } = useThemePreference()
  const styles = useMemo(() => makeStyles(c), [c])
  const brandColor = colorScheme === "dark" ? c.primaryHover : c.primaryActive
  return (
    <View style={styles.brand}>
      <Image source={require("../../assets/swimbuzz-logo.png")} style={styles.logo} />
      <Text style={[styles.brandName, { color: brandColor }]}>SwimBuzz</Text>
    </View>
  )
}

/** The page's name in the middle of the top bar, in the brand's gold. */
export function HeaderTitle({ children }: { children: string }) {
  const c = usePalette()
  const { colorScheme } = useThemePreference()
  const styles = useMemo(() => makeStyles(c), [c])
  return (
    <Text
      accessibilityRole="header"
      numberOfLines={1}
      style={[styles.brandName, { color: colorScheme === "dark" ? c.primaryHover : c.primaryActive }]}
    >
      {children}
    </Text>
  )
}

/** The bell, on the You tab only; everywhere else the You tab's dot says there's something new. */
export function HeaderAlertsButton() {
  const router = useRouter()
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const count = useUnseenAlertCount()
  return (
    <View style={styles.alertWrap}>
      {count > 0 ? (
        <View pointerEvents="none" style={styles.alertBadge}>
          <Text style={styles.alertBadgeText}>{count > 9 ? "9+" : count}</Text>
        </View>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={count > 0 ? `Open notifications, ${count} new` : "Open notifications"}
        hitSlop={8}
        onPress={() => router.push("/notifications")}
        style={({ pressed }) => [styles.alertButton, pressed && styles.pressed]}
      >
        <Icon color={c.text} name="bell" size={20} />
      </Pressable>
    </View>
  )
}

/**
 * Native header for pushed pages. iOS 26: transparent, so it matches the page at rest and iOS's
 * scroll-edge effect blurs content that scrolls under it (Liquid Glass) — those screens' scroll
 * views use contentInsetAdjustmentBehavior="automatic" to start below it. Elsewhere: solid page
 * color, no divider.
 */
export function useAppHeaderOptions() {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const glass = isLiquidGlassAvailable()
  return useMemo(
    () => ({
      headerStyle: glass ? styles.headerGlass : styles.header,
      headerTransparent: glass,
      headerShadowVisible: false,
      headerTintColor: c.text,
      headerTitleStyle: styles.headerTitle,
      headerTitleAlign: "left" as const,
      headerTitleContainerStyle: styles.titleContainer,
      headerLeftContainerStyle: styles.leftContainer,
      headerRightContainerStyle: styles.rightContainer,
    }),
    [c, glass, styles]
  )
}

export function useTabChromeHeaderOptions() {
  const appHeaderOptions = useAppHeaderOptions()
  return useMemo(
    () => ({
      ...appHeaderOptions,
      headerShown: true,
      headerBackVisible: false,
    }),
    [appHeaderOptions]
  )
}
