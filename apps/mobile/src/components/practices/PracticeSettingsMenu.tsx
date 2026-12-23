import { PRIVATE_PRACTICES_ENABLED, type PracticeScope } from "@swimbuzz/shared"
import type {
  DefaultPracticesView,
  PracticeCardLabel,
  PracticePrefsApi,
  PracticeSort,
} from "../../lib/view-preferences"
import { HeaderMenu, type MenuSection } from "../HeaderMenu"

const VIEWS: Array<{ value: DefaultPracticesView; label: string; symbol: string }> = [
  { value: "week", label: "Week", symbol: "calendar.day.timeline.left" },
  { value: "list", label: "List", symbol: "list.bullet" },
  { value: "deleted", label: "Trash", symbol: "trash" },
]

const SCOPES: Array<{ value: PracticeScope; label: string }> = [
  { value: "all", label: "All practices" },
  { value: "team", label: "Team" },
  { value: "mine", label: "Mine (private)" },
]

const CARD_LABELS: Array<{ value: PracticeCardLabel; label: string; symbol: string }> = [
  { value: "time", label: "Time", symbol: "clock" },
  { value: "tags", label: "Tags", symbol: "tag" },
]

const SORTS: Array<{ value: PracticeSort; label: string }> = [
  { value: "date-desc", label: "Date (newest first)" },
  { value: "date-asc", label: "Date (oldest first)" },
  { value: "yards-desc", label: "Distance (longest first)" },
  { value: "yards-asc", label: "Distance (shortest first)" },
]

/**
 * The Practices tab's view settings — the web sidebar's three-dots menu as a three-dots button with
 * the phone's own drop-down: view, scope, what a row shows under its title, and sort (list, Trash),
 * plus "Select practices" (outside Trash), which on web is a toolbar button.
 */
export function PracticeSettingsMenu({
  prefs,
  isStaff,
  onSelect,
}: {
  prefs: PracticePrefsApi
  isStaff: boolean
  /** Enters select mode (to export or delete several practices). */
  onSelect: () => void
}) {
  const views = isStaff ? VIEWS : VIEWS.filter((view) => view.value !== "deleted")
  const browsing = prefs.view !== "deleted"
  const sorts = prefs.view === "list" ? SORTS : prefs.view === "deleted" ? SORTS.slice(0, 2) : []

  const sections: MenuSection[] = [
    {
      items: views.map((view) => ({
        label: view.label,
        symbol: view.symbol,
        selected: prefs.view === view.value,
        onPress: () => prefs.setView(view.value),
      })),
    },
    {
      items:
        browsing && PRIVATE_PRACTICES_ENABLED
          ? SCOPES.map((scope) => ({
              label: scope.label,
              selected: prefs.scope === scope.value,
              onPress: () => prefs.setScope(scope.value),
            }))
          : [],
    },
    {
      items: browsing
        ? CARD_LABELS.map((option) => ({
            label: option.label,
            symbol: option.symbol,
            selected: prefs.cardLabel === option.value,
            onPress: () => prefs.setCardLabel(option.value),
          }))
        : [],
    },
    {
      title: "Sort by",
      items: sorts.map((sort) => ({
        label: sort.label,
        selected: prefs.sort === sort.value,
        onPress: () => prefs.setSort(sort.value),
      })),
    },
    {
      items: browsing ? [{ label: "Select practices", symbol: "checkmark.circle", onPress: onSelect }] : [],
    },
  ]

  return <HeaderMenu label="View settings" sections={sections} />
}
