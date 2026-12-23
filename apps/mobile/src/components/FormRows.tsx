import type { TextInputInstance } from "react-native"
import { useMemo, useRef, type ReactNode } from "react"
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native"
import type { IconName } from "@swimbuzz/shared"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { usePalette } from "@swimbuzz/ui"
import { useThemePreference } from "../lib/theme"
import { NativeMenu, type MenuSection } from "./HeaderMenu"
import { Icon } from "./Icon"
import { Panel } from "./Panel"

/** A form's rows in one rounded box, like the practice editor's. */
export function FormGroup({ children, flush = false }: { children: ReactNode; /** No space below, in a gapped column. */ flush?: boolean }) {
  return <Panel style={flush ? undefined : { marginBottom: spacing.md }}>{children}</Panel>
}

/** Icon and label on the left; a value (›) or a control on the right. */
export function FormRow({
  icon,
  label,
  value,
  placeholder,
  onPress,
  menu,
  opensMenu = menu != null,
  first = false,
  children,
}: {
  icon?: IconName
  label: string
  value?: string
  placeholder?: string
  onPress?: () => void
  /** Choices to pick the value from, in the phone's own drop-down (instead of onPress). */
  menu?: MenuSection[]
  /** Drawn as a drop-down's row (⌃⌄), for one already wrapped in a menu. */
  opensMenu?: boolean
  first?: boolean
  children?: ReactNode
}) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const body = (
    <>
      <View style={styles.icon}>{icon ? <Icon name={icon} size={17} color={c.textSecondary} /> : null}</View>
      <View style={[styles.main, !first && styles.divided]}>
        <Text style={styles.label}>{label}</Text>
        {children ? (
          <View style={styles.control}>{children}</View>
        ) : onPress || opensMenu ? (
          <View style={styles.valueWrap}>
            <Text numberOfLines={1} style={[styles.value, !value && styles.placeholder]}>
              {value || placeholder}
            </Text>
            <Icon name={opensMenu ? "chevronsUpDown" : "chevronRight"} size={opensMenu ? 14 : 16} color={c.textQuaternary} />
          </View>
        ) : (
          <Text style={[styles.value, styles.control]}>{value}</Text>
        )}
      </View>
    </>
  )
  if (menu) {
    return (
      <NativeMenu label={`${label}: ${value || placeholder || ""}`} sections={menu}>
        <View style={styles.row}>{body}</View>
      </NativeMenu>
    )
  }
  if (!onPress) return <View style={styles.row}>{body}</View>
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value || placeholder || ""}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {body}
    </Pressable>
  )
}

/** A FormRow whose value is typed in place; tapping anywhere on the row starts typing. */
export function FormInputRow({
  icon,
  label,
  first,
  style,
  ...input
}: { icon?: IconName; label: string; first?: boolean } & TextInputProps) {
  const c = usePalette()
  const { colorScheme } = useThemePreference()
  const styles = useMemo(() => makeStyles(c), [c])
  const ref = useRef<TextInputInstance>(null)
  return (
    <Pressable accessible={false} onPress={() => ref.current?.focus()}>
      <FormRow icon={icon} label={label} first={first}>
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          placeholderTextColor={c.textTertiary}
          keyboardAppearance={colorScheme}
          {...input}
          style={[styles.input, style]}
        />
      </FormRow>
    </Pressable>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    row: { alignItems: "stretch", flexDirection: "row", minHeight: 48, paddingLeft: spacing.sm },
    pressed: { backgroundColor: c.bgHover },
    icon: { alignItems: "center", justifyContent: "center", width: 26 },
    main: {
      alignItems: "center",
      flex: 1,
      flexDirection: "row",
      gap: spacing.sm,
      marginLeft: spacing.xs,
      paddingRight: spacing.sm,
      paddingVertical: 8,
    },
    divided: { borderTopColor: c.borderSecondary, borderTopWidth: StyleSheet.hairlineWidth },
    label: { color: c.text, flexShrink: 0, fontSize: 16 },
    control: { alignItems: "center", flex: 1, flexDirection: "row", justifyContent: "flex-end" },
    valueWrap: { alignItems: "center", flex: 1, flexDirection: "row", gap: 4, justifyContent: "flex-end" },
    value: { color: c.textSecondary, flexShrink: 1, fontSize: 16, textAlign: "right" },
    placeholder: { color: c.textTertiary },
    input: { color: c.text, flex: 1, fontSize: 16, paddingVertical: 4, textAlign: "right" },
  })
}
