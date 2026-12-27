import { useEffect, useMemo, useState } from "react"
import type { IntrasquadState } from "@swimbuzz/shared"
import { findBestOrderCost, newOrderInput, orderKey, orderOptimal } from "@swimbuzz/shared/intrasquad"

/** Whether the events are already in their most rested order. Null while that's worked out, or when they can't be moved. */
export function useOrderOptimal(state: IntrasquadState): boolean | null {
  const events = useMemo(() => (state.eventsOrdered && !state.heatSheetFinal ? newOrderInput(state) : []), [state])
  const key = useMemo(() => orderKey(events), [events])
  const [best, setBest] = useState<{ key: string; cost: number } | null>(null)
  useEffect(() => {
    if (events.length === 0) return
    return findBestOrderCost(events, (cost) => setBest({ key, cost }))
    // The key covers the events; the order they're in doesn't change the best one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return useMemo(() => (best?.key === key ? orderOptimal(events, best.cost) : null), [best, key, events])
}
