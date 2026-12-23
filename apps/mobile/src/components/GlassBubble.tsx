import type { ReactNode } from "react"
import { GlassView } from "expo-glass-effect"
import { goldButton, usePalette } from "@swimbuzz/ui"

/** Glass button bubbles (iOS 26 header buttons are 44pt round). */
const BUBBLE_SIZE = 44

/**
 * iOS 26 header-button look: interactive Liquid Glass, round for one button, a capsule around
 * several. Only where isLiquidGlassAvailable(); never under a fade (glass renders wrong with opacity).
 */
export function GlassBubble({
  children,
  gold = false,
  size = BUBBLE_SIZE,
}: {
  children: ReactNode
  gold?: boolean
  size?: number
}) {
  const c = usePalette()
  const look = goldButton(c)
  return (
    <GlassView
      isInteractive
      tintColor={gold ? look.backgroundColor : undefined}
      style={[
        {
          alignItems: "center",
          borderRadius: size / 2,
          flexDirection: "row",
          height: size,
          justifyContent: "center",
          minWidth: size,
        },
        gold && { borderColor: look.borderColor, borderWidth: 1 },
      ]}
    >
      {children}
    </GlassView>
  )
}
