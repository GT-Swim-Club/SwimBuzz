import { useMemo, type ReactNode } from "react"
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native"
import {
  formatPoints,
  intrasquadEventName,
  teamPillTones,
  type IconName,
  type IntrasquadCommand,
  type IntrasquadEventItem,
  type IntrasquadSettings,
  type IntrasquadState,
} from "@swimbuzz/shared"
import type { RunTab } from "@swimbuzz/shared/intrasquad"
import { radii, spacing, type ColorPalette } from "@swimbuzz/tokens"
import { Button, goldButton, usePalette } from "@swimbuzz/ui"
import { Icon } from "../Icon"
import { Panel } from "../Panel"
import { TeamPill } from "../TeamPill"

/** What every tab gets: the meet as it stands, and a way to change it. */
export type RunProps = {
  state: IntrasquadState
  /**
   * Send a command. One that can be shown straight away resolves at once, and is undone with the
   * error shown if it fails to save; the rest resolve when saved, false if they weren't.
   */
  run: (command: IntrasquadCommand) => Promise<boolean>
  /** Waiting on a command that can't be shown until it's saved. */
  pending: boolean
  /** Anything still on its way to the server. */
  saving: boolean
  /** Build and save every relay still missing; resolves to why it couldn't, or null. */
  buildRelays: () => Promise<string | null>
  buildingRelays: boolean
  goTo: (tab: RunTab) => void
}

type Teams = Pick<IntrasquadSettings, "teamOne" | "teamTwo">

/** A team's pill in the color its name picks, as on the meet page. */
export function TeamPillFor({ settings, team }: { settings: Teams; team: 1 | 2 | null }) {
  if (!team) return null
  const name = team === 1 ? settings.teamOne : settings.teamTwo
  return <TeamPill team={name} tone={teamPillTones([settings.teamOne, settings.teamTwo])[name]} />
}

/** Both teams' points, from posted events. */
export function Score({ settings, score }: { settings: Teams; score: readonly [number, number] }) {
  const styles = useStyles()
  return (
    <View style={styles.score}>
      {([1, 2] as const).map((team) => (
        <View key={team} style={styles.scoreTeam}>
          <TeamPillFor settings={settings} team={team} />
          <Text style={styles.points}>{formatPoints(score[team - 1])}</Text>
        </View>
      ))}
    </View>
  )
}

/** An event's number, or nothing before it has one. */
export function EventBadge({ number }: { number: number }) {
  const styles = useStyles()
  if (!number) return null
  return (
    <View style={styles.badge}>
      <Text style={styles.badgeText}>{number}</Text>
    </View>
  )
}

/** The top of an event's card. */
export function EventTitle({ event, children }: { event: IntrasquadEventItem; children?: ReactNode }) {
  const styles = useStyles()
  return (
    <View style={styles.eventTitle}>
      <EventBadge number={event.number} />
      <Text numberOfLines={1} accessibilityRole="header" style={styles.eventName}>
        {intrasquadEventName(event)}
      </Text>
      {children}
    </View>
  )
}

/** A small button inside a row or a card's header. */
export function SmallButton({
  label,
  icon,
  onPress,
  primary = false,
  disabled = false,
  busy = false,
}: {
  label: string
  icon?: IconName
  onPress: () => void
  primary?: boolean
  disabled?: boolean
  busy?: boolean
}) {
  const c = usePalette()
  const styles = useStyles()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [
        styles.small,
        primary && styles.smallPrimary,
        pressed && (primary ? styles.smallPrimaryPressed : styles.pressed),
        (disabled || busy) && styles.disabled,
      ]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={c.textSecondary} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={16} color={primary ? c.accent : c.text} /> : null}
          <Text style={[styles.smallText, primary && styles.smallPrimaryText]}>{label}</Text>
        </>
      )}
    </Pressable>
  )
}

/** An icon-only button inside a row. */
export function RowIcon({
  icon,
  label,
  onPress,
  active = false,
  disabled = false,
}: {
  icon: IconName
  label: string
  onPress: () => void
  active?: boolean
  disabled?: boolean
}) {
  const c = usePalette()
  const styles = useStyles()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected: active }}
      disabled={disabled}
      hitSlop={{ top: 6, bottom: 6 }}
      onPress={onPress}
      style={({ pressed }) => [styles.rowIcon, pressed && styles.pressed, disabled && styles.disabled]}
    >
      <Icon name={icon} size={17} color={active ? c.accent : c.textTertiary} />
    </Pressable>
  )
}

/** The app's gold checkbox; its row does the pressing. `partial`: only some of what it stands for is on. */
export function Check({ on, partial = false, disabled = false }: { on: boolean; partial?: boolean; disabled?: boolean }) {
  const c = usePalette()
  const styles = useStyles()
  return (
    <View style={[styles.check, (on || partial) && styles.checkOn, disabled && styles.disabled]}>
      {partial ? <View style={styles.dash} /> : on ? <Icon name="check" size={14} color={c.accent} /> : null}
    </View>
  )
}

/** Nothing to show yet; `action` is what to do about it. */
export function Empty({ children, action }: { children: string; action?: { label: string; onPress: () => void } }) {
  const styles = useStyles()
  return (
    <Panel style={styles.empty}>
      <Text style={styles.emptyText}>{children}</Text>
      {action ? <Button label={action.label} onPress={action.onPress} /> : null}
    </Panel>
  )
}

/** For the slow steps: balancing teams, building relays, making the order. */
export function Working({ label }: { label: string }) {
  const c = usePalette()
  const styles = useStyles()
  return (
    <Panel style={styles.working}>
      <ActivityIndicator color={c.primary} />
      <Text style={styles.emptyText}>{label}</Text>
    </Panel>
  )
}

/** Buttons side by side, sharing the width. */
export function ButtonRow({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const styles = useStyles()
  return <View style={[styles.buttons, style]}>{children}</View>
}

function useStyles() {
  const c = usePalette()
  return useMemo(() => makeStyles(c), [c])
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    score: { alignItems: "center", flexDirection: "row", gap: spacing.md },
    scoreTeam: { alignItems: "center", flexDirection: "row", gap: 6 },
    points: { color: c.text, fontSize: 17, fontVariant: ["tabular-nums"], fontWeight: "700" },
    badge: {
      alignItems: "center",
      backgroundColor: c.primaryBg,
      borderColor: c.primaryBorder,
      borderRadius: 12,
      borderWidth: 1,
      height: 24,
      justifyContent: "center",
      minWidth: 24,
      paddingHorizontal: 3,
    },
    badgeText: { color: c.accent, fontSize: 12, fontVariant: ["tabular-nums"], fontWeight: "700" },
    eventTitle: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.xs,
      minHeight: 48,
      paddingHorizontal: spacing.sm,
      paddingVertical: 6,
    },
    eventName: { color: c.text, flex: 1, fontSize: 16, fontWeight: "600" },
    small: {
      alignItems: "center",
      backgroundColor: c.bgContainer,
      borderColor: c.border,
      borderRadius: radii.md,
      borderWidth: 1,
      flexDirection: "row",
      gap: 6,
      height: 34,
      justifyContent: "center",
      minWidth: 58,
      paddingHorizontal: 12,
    },
    smallPrimary: { backgroundColor: goldButton(c).backgroundColor, borderColor: goldButton(c).borderColor },
    smallPrimaryPressed: { backgroundColor: goldButton(c).pressed },
    smallText: { color: c.text, fontSize: 14, fontWeight: "600" },
    smallPrimaryText: { color: c.accent },
    pressed: { backgroundColor: c.bgHover },
    disabled: { opacity: 0.45 },
    rowIcon: { alignItems: "center", borderRadius: 17, height: 34, justifyContent: "center", width: 34 },
    check: {
      alignItems: "center",
      borderColor: c.border,
      borderRadius: 6,
      borderWidth: 1,
      height: 22,
      justifyContent: "center",
      width: 22,
    },
    dash: { backgroundColor: c.accent, borderRadius: 1, height: 2, width: 10 },
    checkOn: { backgroundColor: c.primaryBg, borderColor: c.primary },
    empty: { alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.xl },
    emptyText: { color: c.textSecondary, fontSize: 14, textAlign: "center" },
    working: { alignItems: "center", gap: spacing.sm, justifyContent: "center", minHeight: 260 },
    buttons: { flexDirection: "row", gap: spacing.xs },
  })
}
