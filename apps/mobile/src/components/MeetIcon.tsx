import { useState } from "react"
import { Image, View } from "react-native"
import { usePalette } from "@swimbuzz/ui"
import { isExternalUrl } from "../lib/href"
import { Icon } from "./Icon"

/** A meet's logo, always shown whole (never cropped); a trophy when it has none. */
export function MeetIcon({ url, size }: { url?: string | null; size: number }) {
  const c = usePalette()
  const [failed, setFailed] = useState<string | null>(null)
  const uri = url && isExternalUrl(url) ? url.trim() : null
  if (uri && failed !== uri) {
    return (
      <Image
        accessible={false}
        source={{ uri }}
        resizeMode="contain"
        onError={() => setFailed(uri)}
        style={{ height: size, width: size }}
      />
    )
  }
  return (
    <View
      style={{
        alignItems: "center",
        backgroundColor: c.primaryBg,
        borderRadius: size * 0.26,
        height: size,
        justifyContent: "center",
        width: size,
      }}
    >
      <Icon name="trophy" size={Math.round(size * 0.46)} color={c.accent} />
    </View>
  )
}
