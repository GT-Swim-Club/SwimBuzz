import { useMemo, type ReactNode } from "react"
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native"
import type { IconName } from "@swimbuzz/shared"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { goldButton, usePalette } from "@swimbuzz/ui"
import { Icon } from "./Icon"

/** A pushed page's title, sized like the practice page's. */
export function PageTitle({ children }: { children: string }) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  return (
    <Text accessibilityRole="header" style={styles.title}>
      {children}
    </Text>
  )
}

/** A detail under a page's title (date, place, course), led by a small icon. */
export function MetaLine({
  icon,
  size = 14,
  children,
}: {
  icon: IconName
  /** The icon's size, and the text's when it's a plain string. */
  size?: number
  children: ReactNode
}) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  return (
    <View style={styles.metaLine}>
      <Icon name={icon} size={size} color={c.textTertiary} />
      <View style={styles.metaText}>
        {typeof children === "string" ? <Text style={[styles.metaCopy, { fontSize: size }]}>{children}</Text> : children}
      </View>
    </View>
  )
}

/** The row of round icon buttons under a page's title. */
export function ActionRow({ children }: { children: ReactNode }) {
  return <View style={rowStyles.actions}>{children}</View>
}

/** A round, icon-only button; `primary` is gold. */
export function IconAction({
  icon,
  label,
  onPress,
  primary = false,
  danger = false,
  busy = false,
}: {
  icon: IconName
  label: string
  onPress: () => void
  primary?: boolean
  /** Red icon and ring (Move to Trash). */
  danger?: boolean
  busy?: boolean
}) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy }}
      disabled={busy}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        primary && styles.actionPrimary,
        danger && styles.actionDanger,
        pressed && (primary ? styles.actionPrimaryPressed : danger ? styles.actionDangerPressed : styles.actionPressed),
      ]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={c.textSecondary} />
      ) : (
        <Icon name={icon} size={18} color={primary ? c.accent : danger ? c.error : c.text} />
      )}
    </Pressable>
  )
}

const rowStyles = StyleSheet.create({
  actions: { flexDirection: "row", gap: 8, marginTop: spacing.md },
})

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    title: { color: c.text, flexShrink: 1, fontSize: 26, fontWeight: "700", letterSpacing: -0.4 },
    metaLine: { alignItems: "center", flexDirection: "row", gap: 8 },
    metaText: { alignItems: "center", flex: 1, flexDirection: "row", flexWrap: "wrap" },
    metaCopy: { color: c.textSecondary, fontSize: 14 },
    action: {
      alignItems: "center",
      backgroundColor: c.bgContainer,
      borderColor: c.borderSecondary,
      borderRadius: 18,
      borderWidth: 1,
      height: 36,
      justifyContent: "center",
      width: 36,
    },
    actionPrimary: { backgroundColor: goldButton(c).backgroundColor, borderColor: goldButton(c).borderColor },
    actionPrimaryPressed: { backgroundColor: goldButton(c).pressed },
    actionDanger: { borderColor: c.errorBorder },
    actionDangerPressed: { backgroundColor: c.errorBg },
    actionPressed: { backgroundColor: c.bgHover },
  })
}
