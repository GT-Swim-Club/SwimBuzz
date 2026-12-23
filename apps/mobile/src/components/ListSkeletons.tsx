import { StyleSheet, View } from "react-native"
import { spacing } from "@swimbuzz/tokens"
import { Skeleton, usePalette } from "@swimbuzz/ui"
import { Panel } from "./Panel"

const WIDTHS = ["58%", "44%", "66%", "50%", "38%", "61%"] as const

/** Stands in for a Panel of rows: leading tile, title and detail line, widths varied per row. */
export function PanelSkeleton({ rows = 6, avatar = true, trailing = false }: { rows?: number; avatar?: boolean; trailing?: boolean }) {
  const c = usePalette()
  return (
    <Panel>
      {Array.from({ length: rows }, (_, i) => (
        <View
          key={i}
          style={{
            alignItems: "center",
            borderTopColor: c.borderSecondary,
            borderTopWidth: i > 0 ? StyleSheet.hairlineWidth : 0,
            flexDirection: "row",
            gap: spacing.sm,
            minHeight: 60,
            paddingHorizontal: spacing.sm,
          }}
        >
          {avatar ? <Skeleton style={{ borderRadius: 18, height: 36, width: 36 }} /> : null}
          <View style={{ flex: 1, gap: 7 }}>
            <Skeleton style={{ height: 14, width: WIDTHS[i % WIDTHS.length] }} />
            <Skeleton style={{ height: 11, width: WIDTHS[(i + 2) % WIDTHS.length] }} />
          </View>
          {trailing ? <Skeleton style={{ height: 14, width: 52 }} /> : null}
        </View>
      ))}
    </Panel>
  )
}

/** Stands in for the two-across gallery. */
export function GallerySkeleton({ rows = 4 }: { rows?: number }) {
  const c = usePalette()
  return (
    <View style={{ gap: spacing.xs }}>
      {Array.from({ length: rows }, (_, row) => (
        <View key={row} style={{ flexDirection: "row", gap: spacing.xs }}>
          {[0, 1].map((col) => (
            <View
              key={col}
              style={{
                borderColor: c.borderSecondary,
                borderRadius: 14,
                borderWidth: 1,
                flex: 1,
                gap: 7,
                padding: spacing.sm,
              }}
            >
              <Skeleton style={{ borderRadius: 18, height: 36, width: 36 }} />
              <Skeleton style={{ height: 14, width: WIDTHS[(row + col) % WIDTHS.length] }} />
              <Skeleton style={{ height: 11, width: "80%" }} />
            </View>
          ))}
        </View>
      ))}
    </View>
  )
}

/** Stands in for a pushed page: title, detail lines, round buttons, then a list. */
export function PageSkeleton({
  icon = false,
  toggle = false,
  label,
}: {
  icon?: boolean
  /** A switch between the page's views, under its details. */
  toggle?: boolean
  label: string
}) {
  return (
    <View accessibilityLabel={label}>
      <View style={{ alignItems: "center", flexDirection: "row", gap: spacing.sm }}>
        {icon ? <Skeleton style={{ borderRadius: 14, height: 56, width: 56 }} /> : null}
        <Skeleton style={{ flex: 1, height: 28, maxWidth: 230 }} />
      </View>
      <View style={{ gap: 8, marginTop: spacing.sm }}>
        <Skeleton style={{ height: 14, width: "55%" }} />
        <Skeleton style={{ height: 14, width: "40%" }} />
      </View>
      {toggle ? <Skeleton style={{ borderRadius: 12, height: 40, marginTop: spacing.lg }} /> : null}
      <Skeleton style={{ height: 12, marginBottom: spacing.xs, marginTop: spacing.lg, width: 96 }} />
      <PanelSkeleton rows={6} avatar={false} trailing />
    </View>
  )
}
