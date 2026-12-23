import { useMemo, type ReactNode } from "react"
import { Pressable, StyleSheet, View } from "react-native"
import { isLiquidGlassAvailable } from "expo-glass-effect"
import type { IconName } from "@swimbuzz/shared"
import { radii, spacing, type ColorPalette } from "@swimbuzz/tokens"
import { goldButton, usePalette } from "@swimbuzz/ui"
import { GlassBubble } from "./GlassBubble"
import { Icon } from "./Icon"

/**
 * The first row of a tab's page: a SearchField that fills the width, and optionally a button after
 * it in Liquid Glass (ToolbarButton's `header` variant). It scrolls away with the page.
 */
export function TabToolbar({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <View style={rowStyles.row}>
      {children}
      {action && isLiquidGlassAvailable() ? <GlassBubble size={BUTTON_SIZE}>{action}</GlassBubble> : action}
    </View>
  )
}

const BUTTON_SIZE = 40

type ButtonLook = {
  icon: IconName
  /** Highlighted (gold icon and a dot), e.g. tags filtered. */
  active?: boolean
  /** A small gold dot, e.g. a search query is applied. */
  dot?: boolean
  variant?: "default" | "primary" | "header" | "headerPrimary"
}

/** How a toolbar button looks, for one whose touches go elsewhere (HeaderMenu's native button). */
export function ToolbarButtonFace({
  icon,
  active = false,
  dot = false,
  variant = "default",
  pressed = false,
}: ButtonLook & { pressed?: boolean }) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const primary = variant === "primary"
  const headerPrimary = variant === "headerPrimary"
  const header = variant === "header" || headerPrimary
  return (
    <View
      style={[
        styles.button,
        active && styles.buttonActive,
        primary && styles.buttonPrimary,
        // On iOS 26 the gold is in the glass around it (CollapsingTabHeader's `rightPrimary`).
        headerPrimary && !isLiquidGlassAvailable() && styles.buttonHeaderPrimary,
        pressed && (primary ? styles.buttonPrimaryPressed : styles.pressed),
      ]}
    >
      <Icon
        name={icon}
        size={header ? 20 : 18}
        color={primary || headerPrimary || active ? c.accent : header ? c.text : c.textSecondary}
      />
      {dot || active ? <View style={styles.dot} /> : null}
    </View>
  )
}

/**
 * A plain 40×40 icon button; `primary` is the gold New button (web's toolbar `controlClass`), and
 * `header` is for the top bar's corners, drawn like the bell and back buttons there
 * (`headerPrimary`: the page's gold main button there).
 */
export function ToolbarButton({ label, onPress, ...look }: ButtonLook & { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={look.active ? { selected: true } : undefined}
      hitSlop={look.variant?.startsWith("header") ? 6 : undefined}
      onPress={onPress}
    >
      {({ pressed }) => <ToolbarButtonFace {...look} pressed={pressed} />}
    </Pressable>
  )
}

const rowStyles = StyleSheet.create({
  row: { alignItems: "center", flexDirection: "row", gap: spacing.xs, marginBottom: spacing.sm, minHeight: BUTTON_SIZE },
})

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    button: { alignItems: "center", borderRadius: 20, height: 40, justifyContent: "center", width: 40 },
    buttonActive: { backgroundColor: c.primaryBg },
    buttonPrimary: {
      backgroundColor: goldButton(c).backgroundColor,
      borderColor: goldButton(c).borderColor,
      borderRadius: radii.md,
      borderWidth: 1,
      height: 36,
      marginLeft: spacing.xxs,
      width: 36,
    },
    buttonHeaderPrimary: {
      backgroundColor: goldButton(c).backgroundColor,
      borderColor: goldButton(c).borderColor,
      borderWidth: 1,
    },
    buttonPrimaryPressed: { backgroundColor: goldButton(c).pressed, borderColor: goldButton(c).borderColor },
    pressed: { backgroundColor: c.bgHover },
    dot: {
      backgroundColor: c.primary,
      borderRadius: 3,
      height: 6,
      position: "absolute",
      right: 7,
      top: 7,
      width: 6,
    },
  })
}
