import type { ReactNode } from "react"
import { Pressable, Text, View } from "react-native"
import { spacing } from "@swimbuzz/tokens"
import { SubtitleSegments, usePalette } from "@swimbuzz/ui"

/** A two-across card in gallery view: optional icon, title, then a line or two of detail. */
export function GalleryTile({
  icon,
  title,
  titleAdornment,
  subtitle,
  subtitleSegments,
  onPress,
}: {
  /** Above the title, e.g. a meet's logo or an athlete's initials. */
  icon?: ReactNode
  title: string
  /** Rendered as a sibling right after the title (e.g. a staff badge icon) — never nested inside the title Text. */
  titleAdornment?: ReactNode
  subtitle?: string
  /** " · "-joined segments (string or node) — for a subtitle containing a pressable element. Takes precedence over `subtitle`. */
  subtitleSegments?: ReactNode[]
  onPress?: () => void
}) {
  const c = usePalette()
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : undefined}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => ({
        backgroundColor: pressed ? c.bgHover : c.bgContainer,
        borderColor: c.borderSecondary,
        borderRadius: 14,
        borderWidth: 1,
        flex: 1,
        marginBottom: spacing.xs,
        marginHorizontal: spacing.xxs,
        minHeight: 88,
        padding: spacing.sm,
      })}
    >
      {icon ? <View style={{ marginBottom: spacing.xs }}>{icon}</View> : null}
      <View style={{ alignItems: "center", flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
        <Text numberOfLines={2} style={{ color: c.text, flexShrink: 1, fontSize: 15, fontWeight: "600" }}>
          {title}
        </Text>
        {titleAdornment}
      </View>
      {subtitleSegments ? (
        <View style={{ alignItems: "center", flexDirection: "row", flexWrap: "wrap", marginTop: 4 }}>
          <SubtitleSegments
            segments={subtitleSegments}
            textStyle={{ color: c.textTertiary, fontSize: 12, lineHeight: 16 }}
          />
        </View>
      ) : subtitle ? (
        <Text numberOfLines={3} style={{ color: c.textTertiary, fontSize: 12, lineHeight: 16, marginTop: 4 }}>
          {subtitle}
        </Text>
      ) : null}
    </Pressable>
  )
}
