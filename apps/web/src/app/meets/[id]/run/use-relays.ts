import { useEffect, useState } from "react"
import type { RelayResult } from "@/lib/meet/relay-builder"
import type { IntrasquadEventItem, IntrasquadState } from "@swimbuzz/shared"
import { enteredLegTimes } from "@swimbuzz/shared/intrasquad"
import { fetchRelays } from "./build-relays"

/** Kept so going between tabs doesn't load them again. */
const cache = new Map<string, Promise<RelayResult>>()

/** The fastest relays from these swimmers, with their leg times. Null while loading, or with no relays to find. */
export function useRelays(state: IntrasquadState, event: IntrasquadEventItem, athleteIds: string[], relayCount: number) {
  const ids = [...athleteIds].sort()
  // Times given at sign-up can change too.
  const key = [state.meetId, event.id, relayCount, ...ids, JSON.stringify(enteredLegTimes(state, event))].join()
  const [loaded, setLoaded] = useState<{ key: string; result: RelayResult | null; error: string | null } | null>(null)
  useEffect(() => {
    if (relayCount === 0) return
    let current = true
    let request = cache.get(key)
    if (!request) {
      request = fetchRelays(state, event, ids, relayCount)
      cache.set(key, request)
    }
    request.then(
      (result) => current && setLoaded({ key, result, error: null }),
      (err) => {
        cache.delete(key)
        if (current) setLoaded({ key, result: null, error: err instanceof Error ? err.message : "Couldn't load times" })
      }
    )
    return () => {
      current = false
    }
    // The key covers the event, who can swim it and the times they gave.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return loaded?.key === key ? loaded : null
}
