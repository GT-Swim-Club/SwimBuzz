export const RUN_TABS = [
  { value: "events", label: "Events" },
  { value: "entries", label: "Entries" },
  { value: "teams", label: "Teams" },
  { value: "relays", label: "Relays" },
  { value: "program", label: "Program" },
  { value: "results", label: "Results" },
] as const

export type RunTab = (typeof RUN_TABS)[number]["value"]

export function isRunTab(value: unknown): value is RunTab {
  return RUN_TABS.some((tab) => tab.value === value)
}
