import { withAlpha } from "@swimbuzz/ui"

/** Steps along a fade, enough for a smooth curve. */
const STEPS = 12

/** Smoothstep: flat at both ends, so a fade has no corner where it begins or ends. */
function smooth(t: number) {
  return t * t * (3 - 2 * t)
}

/** A LinearGradient's colors and locations easing `color` from one opacity to another. */
export function fadeStops(color: string, from: number, to: number) {
  const steps = Array.from({ length: STEPS + 1 }, (_, i) => i / STEPS)
  return {
    colors: steps.map((t) => withAlpha(color, from + (to - from) * smooth(t))) as [string, string, ...string[]],
    locations: steps as [number, number, ...number[]],
  }
}
