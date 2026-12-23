import { useRef, type ReactNode } from "react"
import { Pressable, StyleSheet, Text, View } from "react-native"
import ReanimatedSwipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable"
import type { IconName } from "@swimbuzz/shared"
import { usePalette } from "@swimbuzz/ui"
import { Icon } from "./Icon"

export type SwipeAction = { label: string; icon: IconName; destructive?: boolean; onPress: () => void }

/** The row left open, if any: opening another closes it. */
let openRow: SwipeableMethods | null = null

/** A list row that slides left to show its actions, like Mail's. Give them another way in too (a menu). */
export function SwipeRow({ actions, children }: { actions: SwipeAction[]; children: ReactNode }) {
  const c = usePalette()
  const ref = useRef<SwipeableMethods>(null)
  if (actions.length === 0) return children
  return (
    <ReanimatedSwipeable
      ref={ref}
      friction={1.5}
      overshootFriction={8}
      rightThreshold={36}
      childrenContainerStyle={{ backgroundColor: c.bgContainer }}
      onSwipeableWillOpen={() => {
        if (openRow !== ref.current) openRow?.close()
        openRow = ref.current
      }}
      onSwipeableClose={() => {
        if (openRow === ref.current) openRow = null
      }}
      renderRightActions={(_progress, _translation, row) => (
        <View style={styles.actions}>
          {actions.map((action) => {
            const color = action.destructive ? c.error : c.accent
            return (
              <Pressable
                key={action.label}
                accessibilityRole="button"
                accessibilityLabel={action.label}
                onPress={() => {
                  row.close()
                  action.onPress()
                }}
                style={({ pressed }) => [
                  styles.action,
                  { backgroundColor: pressed ? c.bgHover : action.destructive ? c.errorBg : c.primaryBg },
                ]}
              >
                <Icon name={action.icon} size={19} color={color} />
                <Text style={[styles.label, { color }]}>{action.label}</Text>
              </Pressable>
            )
          })}
        </View>
      )}
    >
      {children}
    </ReanimatedSwipeable>
  )
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row" },
  action: { alignItems: "center", gap: 4, justifyContent: "center", width: 84 },
  label: { fontSize: 12, fontWeight: "600" },
})
