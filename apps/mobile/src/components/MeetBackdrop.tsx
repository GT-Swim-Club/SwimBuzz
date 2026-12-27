import { Image, StyleSheet, View } from "react-native"
import { usePalette, withAlpha } from "@swimbuzz/ui"
import { isExternalUrl } from "../lib/href"
import { useThemePreference } from "../lib/theme"

/** How much of the page color covers the banner, as on the web. */
const WASH = { light: 0.88, dark: 0.9 }

/** A meet's banner filling the page behind its content, faint, and still while the page scrolls. */
export function MeetBackdrop({ url }: { url: unknown }) {
  const c = usePalette()
  const { colorScheme } = useThemePreference()
  if (typeof url !== "string" || !isExternalUrl(url)) return null
  return (
    <View accessible={false} pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image source={{ uri: url.trim() }} resizeMode="cover" style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(c.bgContainer, WASH[colorScheme]) }]} />
    </View>
  )
}
