"use client"

import { useSyncExternalStore } from "react"

const subscribeToNothing = () => () => {}

/**
 * False during server rendering and the hydrating render, true after — for portals and anything
 * else that has to wait for the browser, without a `setMounted(true)` effect (which renders twice).
 */
export function useIsClient(): boolean {
  return useSyncExternalStore(subscribeToNothing, () => true, () => false)
}
