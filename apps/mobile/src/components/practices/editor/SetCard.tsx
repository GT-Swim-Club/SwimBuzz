import { useMemo } from "react"
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native"
import { isHtmlEmpty } from "@swimbuzz/shared"
import { radii, spacing, type ColorPalette } from "@swimbuzz/tokens"
import { usePalette } from "@swimbuzz/ui"
import { useThemePreference } from "../../../lib/theme"
import { FormattedText } from "../../FormattedText"
import { NativeMenu, type MenuSection } from "../../HeaderMenu"
import { Icon } from "../../Icon"
import type { Course, SetForm } from "./practice-form"

/**
 * One set in the editor, like web's set card: name and distance on top, the workout (rich
 * text, edited full screen) below, and a ⋯ menu for reordering, side-by-side rows and delete.
 */
export function SetCard({
  set,
  index,
  course,
  onChange,
  onEditWorkout,
  menu,
}: {
  set: SetForm
  index: number
  course: Course
  onChange: (patch: Partial<SetForm>, historyKey?: string) => void
  onEditWorkout: () => void
  /** Reordering, side by side, delete. */
  menu: MenuSection[]
}) {
  const c = usePalette()
  const { colorScheme } = useThemePreference()
  const styles = useMemo(() => makeStyles(c), [c])
  const joined = index > 0 && !set.startsNewRow
  const empty = isHtmlEmpty(set.content)

  return (
    <View style={[styles.card, joined && styles.cardJoined]}>
      {joined ? (
        <View style={styles.joinedTag}>
          <Icon name="columns" size={12} color={c.accent} />
          <Text style={styles.joinedText}>Beside set {index}</Text>
        </View>
      ) : null}
      <View style={styles.header}>
        <View style={styles.number}>
          <Text style={styles.numberText}>{index + 1}</Text>
        </View>
        <TextInput
          accessibilityLabel={`Set ${index + 1} name`}
          value={set.title}
          onChangeText={(title) => onChange({ title }, `set:${set.key}:title`)}
          placeholder="Set name"
          placeholderTextColor={c.textTertiary}
          keyboardAppearance={colorScheme}
          returnKeyType="done"
          style={styles.name}
        />
        <View style={styles.distanceWrap}>
          <TextInput
            accessibilityLabel={`Set ${index + 1} distance`}
            value={set.distance}
            onChangeText={(value) =>
              onChange({ distance: value.replace(/\D/g, "").slice(0, 5) }, `set:${set.key}:distance`)
            }
            placeholder="0"
            placeholderTextColor={c.textQuaternary}
            keyboardType="number-pad"
            keyboardAppearance={colorScheme}
            style={styles.distance}
          />
          <Text style={styles.course}>{course}</Text>
        </View>
        <NativeMenu label={`Set ${index + 1} options`} sections={menu}>
          <View style={styles.menuButton}>
            <Icon name="moreHorizontal" size={18} color={c.textSecondary} />
          </View>
        </NativeMenu>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Edit set ${index + 1} workout`}
        onPress={onEditWorkout}
        style={({ pressed }) => [styles.workout, pressed && styles.pressed]}
      >
        {empty ? (
          <View style={styles.placeholderRow}>
            <Icon name="pencil" size={14} color={c.textTertiary} />
            <Text style={styles.placeholder}>Write the workout</Text>
          </View>
        ) : (
          <FormattedText html={set.content} />
        )}
      </Pressable>
    </View>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    card: {
      backgroundColor: c.bgContainer,
      borderColor: c.borderSecondary,
      borderRadius: 14,
      borderWidth: 1,
      overflow: "hidden",
    },
    // A set beside the previous one hangs off it with a gold edge (web's side-by-side row).
    cardJoined: { borderLeftColor: c.primary, borderLeftWidth: 3 },
    joinedTag: {
      alignItems: "center",
      flexDirection: "row",
      gap: 4,
      paddingHorizontal: spacing.sm,
      paddingTop: spacing.xs,
    },
    joinedText: { color: c.accent, fontSize: 11, fontWeight: "600" },
    header: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.xs,
      paddingLeft: spacing.sm,
      paddingRight: spacing.xxs,
      paddingVertical: spacing.xxs,
    },
    number: {
      alignItems: "center",
      backgroundColor: c.primaryBg,
      borderRadius: 11,
      height: 22,
      justifyContent: "center",
      minWidth: 22,
    },
    numberText: { color: c.accent, fontSize: 12, fontVariant: ["tabular-nums"], fontWeight: "700" },
    name: { color: c.text, flex: 1, fontSize: 16, fontWeight: "600", minHeight: 40, paddingVertical: 0 },
    distanceWrap: {
      alignItems: "center",
      backgroundColor: c.bgLayout,
      borderRadius: radii.md,
      flexDirection: "row",
      height: 32,
      paddingHorizontal: 8,
    },
    distance: {
      color: c.text,
      fontSize: 15,
      fontVariant: ["tabular-nums"],
      fontWeight: "600",
      minWidth: 34,
      paddingVertical: 0,
      textAlign: "right",
    },
    course: { color: c.textTertiary, fontSize: 11, fontWeight: "600", marginLeft: 4 },
    menuButton: {
      alignItems: "center",
      borderRadius: 18,
      height: 36,
      justifyContent: "center",
      width: 36,
    },
    pressed: { backgroundColor: c.bgHover },
    workout: {
      borderTopColor: c.borderSecondary,
      borderTopWidth: StyleSheet.hairlineWidth,
      minHeight: 56,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.sm,
    },
    placeholderRow: { alignItems: "center", flexDirection: "row", gap: 6, paddingVertical: 6 },
    placeholder: { color: c.textTertiary, fontSize: 15 },
  })
}
