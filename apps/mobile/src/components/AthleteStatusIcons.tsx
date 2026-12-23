import { useState } from "react"
import { Alert, Pressable, StyleSheet, View } from "react-native"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  athleteStatusIcons,
  CLEARANCE_CHECK_LABEL,
  type AthleteClearanceSummary,
  type AthleteStatusIcon,
  type AthleteStatusTone,
  type ClearanceCheck,
} from "@swimbuzz/shared"
import { usePalette } from "@swimbuzz/ui"
import { spacing } from "@swimbuzz/tokens"
import { api } from "../lib/api"
import { NativeMenu } from "./HeaderMenu"
import { Icon } from "./Icon"

type Palette = ReturnType<typeof usePalette>

/** complete = green, partial = yellow, missing = red. */
function toneColor(c: Palette, tone: AthleteStatusTone): string {
  if (tone === "complete") return c.successText
  if (tone === "partial") return c.warningText
  return c.error
}

/**
 * Staff only: status icons beside the athlete's name on their profile — physical, concussion
 * test, SwimCloud times — green / yellow / red. There's no hover on touch, so a tap explains
 * the status: a clearance icon opens a menu to correct it; the stopwatch offers a times import request.
 */
export function AthleteStatusIcons({
  athleteId,
  swimCloudIds,
  timesSyncedAt,
  onRequestImport,
  canEdit = true,
}: {
  athleteId: string
  swimCloudIds: readonly unknown[]
  timesSyncedAt: string | null
  onRequestImport?: () => void
  /** Staff: tap a clearance icon to correct it. Otherwise it just shows its status. */
  canEdit?: boolean
}) {
  const c = usePalette()
  const queryClient = useQueryClient()
  const [saving, setSaving] = useState(false)
  const { data } = useQuery({
    queryKey: ["athlete-clearance", athleteId],
    queryFn: () => api.getAthleteClearance(athleteId),
  })
  const status = data?.clearance
  const items = athleteStatusIcons({ clearance: status, swimCloudIds, timesSyncedAt })

  function press(item: AthleteStatusIcon) {
    if (item.key === "swimcloud") {
      const linked = swimCloudIds.length > 0
      if (linked && onRequestImport) {
        Alert.alert("SwimCloud times", item.label, [
          { text: "Cancel", style: "cancel" },
          { text: "Request import", onPress: onRequestImport },
        ])
      } else {
        Alert.alert("SwimCloud times", linked ? item.label : `${item.label}. A coach can add a SwimCloud ID.`)
      }
      return
    }
    Alert.alert(item.key === "physical" ? "Physical" : "Concussion test", item.label)
  }

  async function setCleared(check: ClearanceCheck, cleared: boolean) {
    if (!status || status[check].cleared === cleared) return
    setSaving(true)
    try {
      await api.updateAthleteClearance(athleteId, {
        physical: { cleared: check === "physical" ? cleared : status.physical.cleared },
        concussion: { cleared: check === "concussion" ? cleared : status.concussion.cleared },
      })
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["athlete-clearance", athleteId] }),
        queryClient.invalidateQueries({ queryKey: ["clearance"] }),
        queryClient.invalidateQueries({ queryKey: ["athletes"] }),
      ])
    } catch (err) {
      Alert.alert("Could not save clearance", err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <View style={styles.icons}>
        {items.map((item) => {
          const icon = <Icon name={item.icon} size={20} color={toneColor(c, item.tone)} />
          const check = item.key === "swimcloud" ? null : item.key
          // Staff correct a clearance from the icon's own menu; the rest just say what they mean.
          if (check && canEdit && status) {
            return (
              <NativeMenu
                key={item.key}
                label={item.label}
                sections={[
                  {
                    title: CLEARANCE_CHECK_LABEL[check],
                    items: [true, false].map((cleared) => ({
                      label: cleared ? "Complete" : "Incomplete",
                      selected: status[check].cleared === cleared,
                      disabled: saving,
                      onPress: () => void setCleared(check, cleared),
                    })),
                  },
                ]}
              >
                <View style={styles.icon}>{icon}</View>
              </NativeMenu>
            )
          }
          return (
            <Pressable
              key={item.key}
              onPress={() => press(item)}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              style={({ pressed }) => [styles.icon, pressed && { opacity: 0.6 }]}
            >
              {icon}
            </Pressable>
          )
        })}
      </View>

    </>
  )
}

/**
 * Staff only: compact, display-only status icons for a roster row or tile (the row itself opens the
 * athlete): bare icons side by side. Status is in the accessibility label since there's no hover on touch.
 */
export function AthleteStatusRowIcons({
  clearance,
  swimCloudIds,
  timesSyncedAt,
}: {
  clearance?: AthleteClearanceSummary | null
  swimCloudIds?: readonly unknown[] | null
  timesSyncedAt?: string | null
}) {
  const c = usePalette()
  const items = athleteStatusIcons({ clearance, swimCloudIds, timesSyncedAt })
  return (
    <View style={styles.rowIcons} accessible accessibilityLabel={items.map((i) => i.label).join(", ")}>
      {items.map((item) => (
        <Icon key={item.key} name={item.icon} size={15} color={toneColor(c, item.tone)} />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  // Same 2pt gap as the staff badge beside it, so the name and every icon sit evenly apart.
  icons: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  icon: {
    padding: 2,
  },
  rowIcons: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  actions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
})
