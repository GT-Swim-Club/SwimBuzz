import { Image, StyleSheet, Text, View } from "react-native"
import { usePalette } from "@swimbuzz/ui"
import { initialsFromName } from "@swimbuzz/shared"

export function UserAvatar({
  image,
  name,
  email,
  size = 40,
}: {
  image?: string | null
  name?: string | null
  email?: string | null
  size?: number
}) {
  const initials = initialsFromName(name, email)
  const c = usePalette()
  return (
    <View
      style={[
        styles.wrap,
        {
          backgroundColor: c.primaryBg,
          borderRadius: size / 2,
          height: size,
          width: size,
        },
      ]}
    >
      {image ? (
        <Image source={{ uri: image }} style={{ height: size, width: size }} />
      ) : (
        <Text style={[styles.initials, { color: c.primaryActive, fontSize: Math.max(10, size * 0.36) }]}>
          {initials}
        </Text>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  initials: { fontWeight: "700" },
})
