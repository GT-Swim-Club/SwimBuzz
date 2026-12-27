import { useMemo, type ReactNode } from "react"
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native"
import type { IconName } from "@swimbuzz/shared"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { SubtitleSegments, usePalette, withAlpha } from "@swimbuzz/ui"
import { Icon } from "./Icon"

/**
 * One rounded list: rows inside are split by hairlines instead of each being its own card. `clear`
 * is for a page with a photo behind it, which shows through.
 */
export function Panel({
  children,
  clear = false,
  style,
}: {
  children: ReactNode
  clear?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  return <View style={[styles.panel, clear && styles.clear, style]}>{children}</View>
}

/**
 * A row in a rounded list. Inside a Panel pass `first` (no divider above). In a virtualized list
 * there's no shared Panel, so pass `edge` and the rows draw the panel's outline between them.
 */
export function PanelRow({
  title,
  titleLines = 1,
  titleAdornment,
  subtitle,
  subtitleSegments,
  subtitleLines,
  note,
  left,
  right,
  onPress,
  first = false,
  edge,
  highlighted = false,
  chevron,
  accessibilityLabel,
}: {
  title: string
  titleLines?: number
  /** Beside the title (a staff badge), never nested in its Text. */
  titleAdornment?: ReactNode
  subtitle?: string
  /** " · "-joined parts, for a subtitle with a pressable date in it. Wins over `subtitle`. */
  subtitleSegments?: ReactNode[]
  subtitleLines?: number
  /** A second detail line on its own, cut short if it doesn't fit (a meet's pool). */
  note?: string | null
  left?: ReactNode
  right?: ReactNode
  onPress?: () => void
  first?: boolean
  edge?: { first: boolean; last: boolean }
  /** A soft gold wash (you, an unread alert). */
  highlighted?: boolean
  /** Defaults to on for tappable rows with nothing on the right. */
  chevron?: boolean
  accessibilityLabel?: string
}) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const isFirst = edge ? edge.first : first
  const showChevron = chevron ?? (Boolean(onPress) && right == null)
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.row,
        edge && styles.edge,
        edge?.first && styles.edgeFirst,
        edge?.last && styles.edgeLast,
        highlighted && styles.highlighted,
        pressed && styles.pressed,
      ]}
    >
      {isFirst ? null : <View pointerEvents="none" style={styles.divider} />}
      {left}
      <View style={styles.body}>
        <View style={styles.titleLine}>
          <Text numberOfLines={titleLines} style={styles.title}>
            {title}
          </Text>
          {titleAdornment}
        </View>
        {subtitleSegments ? (
          <View style={styles.segments}>
            <SubtitleSegments segments={subtitleSegments} textStyle={styles.segmentText} />
          </View>
        ) : subtitle ? (
          <Text numberOfLines={subtitleLines} style={styles.subtitle}>
            {subtitle}
          </Text>
        ) : null}
        {note ? (
          <Text numberOfLines={1} style={styles.note}>
            {note}
          </Text>
        ) : null}
      </View>
      {right}
      {showChevron ? <Icon name="chevronRight" size={16} color={c.textQuaternary} /> : null}
    </Pressable>
  )
}

/** A round 36pt tile holding an icon or initials at the left of a row. */
export function RowAvatar({ text, icon }: { text?: string; icon?: IconName }) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  return (
    <View style={styles.avatar}>
      {icon ? <Icon name={icon} size={17} color={c.accent} /> : <Text style={styles.avatarText}>{text}</Text>}
    </View>
  )
}

/** Small gold caps over a list or section. */
export function GroupLabel({
  children,
  right,
  style,
}: {
  children: string
  right?: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  return (
    <View style={[styles.labelRow, style]}>
      <Text accessibilityRole="header" style={styles.label}>
        {children}
      </Text>
      {right}
    </View>
  )
}

/** A short message in place of a list with nothing in it. */
export function EmptyPanel({ children, clear }: { children: string; clear?: boolean }) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  return (
    <Panel clear={clear} style={styles.emptyPanel}>
      <Text style={styles.emptyText}>{children}</Text>
    </Panel>
  )
}

const RADIUS = 14

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    panel: {
      backgroundColor: c.bgContainer,
      borderColor: c.borderSecondary,
      borderRadius: RADIUS,
      borderWidth: 1,
      overflow: "hidden",
    },
    clear: { backgroundColor: undefined, borderColor: withAlpha(c.text, 0.08) },
    row: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.sm,
      minHeight: 56,
      paddingHorizontal: spacing.sm,
      paddingVertical: 10,
    },
    edge: { borderColor: c.borderSecondary, borderLeftWidth: 1, borderRightWidth: 1, overflow: "hidden" },
    edgeFirst: { borderTopLeftRadius: RADIUS, borderTopRightRadius: RADIUS, borderTopWidth: 1 },
    edgeLast: { borderBottomLeftRadius: RADIUS, borderBottomRightRadius: RADIUS, borderBottomWidth: 1 },
    divider: {
      backgroundColor: c.borderSecondary,
      height: StyleSheet.hairlineWidth,
      left: 0,
      position: "absolute",
      right: 0,
      top: 0,
    },
    highlighted: { backgroundColor: c.primaryBg },
    pressed: { backgroundColor: c.bgHover },
    body: { flex: 1, minWidth: 0 },
    titleLine: { alignItems: "center", flexDirection: "row", gap: 6 },
    title: { color: c.text, flexShrink: 1, fontSize: 16, fontWeight: "600" },
    subtitle: { color: c.textTertiary, fontSize: 13, lineHeight: 18, marginTop: 2 },
    note: { color: c.textTertiary, fontSize: 13, lineHeight: 18 },
    segments: { alignItems: "center", flexDirection: "row", flexWrap: "wrap", marginTop: 2 },
    segmentText: { color: c.textTertiary, fontSize: 13, lineHeight: 18 },
    avatar: {
      alignItems: "center",
      backgroundColor: c.primaryBg,
      borderRadius: 18,
      height: 36,
      justifyContent: "center",
      width: 36,
    },
    avatarText: { color: c.accent, fontSize: 13, fontWeight: "700" },
    labelRow: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: spacing.xs,
      paddingHorizontal: spacing.xxs,
    },
    label: {
      color: c.accent,
      flexShrink: 1,
      fontSize: 12,
      fontWeight: "700",
      letterSpacing: 0.4,
      textTransform: "uppercase",
    },
    emptyPanel: { alignItems: "center", paddingHorizontal: spacing.md, paddingVertical: spacing.xl },
    emptyText: { color: c.textSecondary, fontSize: 14, textAlign: "center" },
  })
}
