import type { IntrasquadState } from "@swimbuzz/shared"
import { unbuiltRelays } from "./build-relays"
import { RUN_TABS, type RunTab } from "./tabs"

/** Which steps of the meet are finished. A final heat sheet settles everything before it. */
export function doneSteps(state: IntrasquadState): Set<RunTab> {
  const final = state.heatSheetFinal
  const swimming = state.swimmers.filter((s) => !s.scratched)
  const entries = state.swimmers.length > 0 && !state.settings.signupsOpen
  const teams = swimming.length > 0 && swimming.every((s) => s.team)
  // A relay without a time (NT) still needs one.
  const relays = unbuiltRelays(state).length === 0 && state.relays.every((r) => r.seedMs > 0)
  const done: Record<RunTab, boolean> = {
    events: state.events.length > 0,
    entries: final || entries,
    teams: final || (entries && teams),
    relays: final || (entries && teams && relays),
    heats: final,
    results: final && state.events.every((e) => e.posted),
  }
  return new Set(RUN_TABS.map((t) => t.value).filter((tab) => done[tab]))
}

/** Where to open: the first step that isn't finished. */
export function nextStep(state: IntrasquadState): RunTab {
  const done = doneSteps(state)
  return RUN_TABS.find((t) => !done.has(t.value))?.value ?? "results"
}
