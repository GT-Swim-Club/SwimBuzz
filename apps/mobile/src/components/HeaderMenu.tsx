import type { ReactNode } from "react"
import { ActivityIndicator, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import { MenuView, type MenuAction } from "@react-native-menu/menu"
import type { IconName } from "@swimbuzz/shared"
import { usePalette } from "@swimbuzz/ui"
import { useThemePreference } from "../lib/theme"
import { ToolbarButtonFace } from "./TabToolbar"

export type MenuItem = {
  label: string
  /** SF Symbol beside the label (iOS; Android's menu has no matching icon set). */
  symbol?: string
  /** A smaller second line (iOS). */
  hint?: string
  /** Checked. */
  selected?: boolean
  /** Red, for removing things. */
  destructive?: boolean
  disabled?: boolean
  /** Leaves the menu open after a tap, for picking several (iOS 16+; Android's popup always closes). */
  keepOpen?: boolean
  onPress: () => void
}

/** Items shown together, with a divider (and optional small title) between sections. */
export type MenuSection = {
  title?: string
  /** Tucks the items into a submenu opened from one row, named `title`, with this SF Symbol. */
  submenu?: { symbol: string }
  items: MenuItem[]
}

/** One section to pick one of a list from (a season, an event). */
export function choiceSection<T extends string>(
  options: ReadonlyArray<{ value: T; label: string }>,
  value: T | null | undefined,
  onPick: (value: T) => void
): MenuSection {
  return {
    items: options.map((option) => ({
      label: option.label,
      selected: option.value === value,
      onPress: () => onPick(option.value),
    })),
  }
}

function menuActions(sections: MenuSection[]): MenuAction[] {
  return sections
    .map((section, s) => ({ section, s }))
    .filter(({ section }) => section.items.length > 0)
    .map(({ section, s }) => ({
      id: `section-${s}`,
      title: section.title ?? "",
      image: Platform.OS === "ios" ? section.submenu?.symbol : undefined,
      displayInline: !section.submenu,
      subactions: section.items.map((item, i) => ({
        id: `${s}:${i}`,
        title: item.label,
        subtitle: item.hint,
        state: item.selected ? "on" : "off",
        attributes: {
          destructive: item.destructive ?? false,
          disabled: item.disabled ?? false,
          keepsMenuPresented: item.keepOpen ?? false,
        },
        image: Platform.OS === "ios" ? item.symbol : undefined,
      })),
    }))
}

function pressItem(sections: MenuSection[], id: string) {
  const [s, i] = id.split(":").map(Number)
  sections[s!]?.items[i!]?.onPress()
}

/**
 * The phone's own drop-down menu (iOS pull-down, Android popup) on whatever it wraps. Picking an
 * item closes it, unless the item says `keepOpen`.
 */
export function NativeMenu({
  label,
  sections,
  children,
}: {
  /** What the button does, for screen readers. */
  label: string
  sections: MenuSection[]
  /** How the button looks; its touches go to the native menu button on top. */
  children: ReactNode
}) {
  const { colorScheme } = useThemePreference()
  const actions = menuActions(sections)

  // MenuView passes these on to its native view; its types just don't list them.
  const a11y = { accessible: true, accessibilityRole: "button", accessibilityLabel: label }

  return (
    <MenuView
      {...a11y}
      actions={actions}
      themeVariant={colorScheme}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
      onPressAction={({ nativeEvent }) => pressItem(sections, nativeEvent.event)}
    >
      <View pointerEvents="none">{children}</View>
    </MenuView>
  )
}

/**
 * Long-pressing what it wraps opens the phone's menu for it (iOS lifts the item, as on the Home
 * Screen); taps still go to the item. Only a shortcut: every action needs another way in too.
 */
export function LongPressMenu({
  sections,
  style,
  children,
}: {
  sections: MenuSection[]
  style?: StyleProp<ViewStyle>
  children: ReactNode
}) {
  const { colorScheme } = useThemePreference()
  const actions = menuActions(sections)
  if (actions.length === 0) return style ? <View style={style}>{children}</View> : children
  return (
    <MenuView
      shouldOpenOnLongPress
      actions={actions}
      themeVariant={colorScheme}
      onPressAction={({ nativeEvent }) => pressItem(sections, nativeEvent.event)}
      style={style}
    >
      {children}
    </MenuView>
  )
}

/** A round icon button (three dots, tags, share) that opens a NativeMenu; `variant` is ToolbarButton's. */
export function HeaderMenu({
  icon = "moreHorizontal",
  label,
  active = false,
  busy = false,
  variant = "header",
  sections,
}: {
  icon?: IconName
  label: string
  /** Highlighted (gold icon and a dot), e.g. tags filtered. */
  active?: boolean
  /** A spinner in place of the icon while something picked from the menu is running. */
  busy?: boolean
  variant?: "default" | "header" | "headerPrimary"
  sections: MenuSection[]
}) {
  const c = usePalette()
  return (
    <NativeMenu label={label} sections={sections}>
      {busy ? (
        <View style={styles.busy}>
          <ActivityIndicator size="small" color={c.textSecondary} />
        </View>
      ) : (
        <ToolbarButtonFace icon={icon} active={active} variant={variant} />
      )}
    </NativeMenu>
  )
}

const styles = StyleSheet.create({
  busy: { alignItems: "center", height: 40, justifyContent: "center", width: 40 },
})
