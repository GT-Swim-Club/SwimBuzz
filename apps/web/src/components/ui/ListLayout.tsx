"use client"

import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from "react"
import { AppIcon } from "@/components/ui/AppIcon"
import HoverDetail from "@/components/ui/HoverDetail"
import {
  SegmentedToggle,
  segmentedIconClass,
  segmentedIconOptionClass,
  segmentedIconStroke,
} from "@/components/ui/SegmentedToggle"
import { toolbarIconButtonClass } from "@/components/ui/FluidToolbar"
import { readSavedListLayout, saveListLayout, type ListLayout, type ListLayoutPage } from "@/lib/list-layout"

const SavedListLayoutsContext = createContext<Record<ListLayoutPage, ListLayout> | null>(null)

/**
 * Each page's saved layout as the server read it for this document, so a
 * loading skeleton server-renders (and hydrates) in the right layout.
 */
export function SavedListLayoutsProvider({
  layouts,
  children,
}: {
  layouts: Record<ListLayoutPage, ListLayout>
  children: ReactNode
}) {
  return <SavedListLayoutsContext.Provider value={layouts}>{children}</SavedListLayoutsContext.Provider>
}

const subscribeNever = () => () => {}

/**
 * Renders `list` or `gallery` for `page`'s saved layout. For loading.tsx files,
 * which must not read cookies themselves: that would keep Next from prefetching
 * them, so navigating in would flash the parent route's skeleton first — and a
 * prefetched copy would keep the layout from before the last toggle.
 */
export function SavedListLayout({ page, list, gallery }: { page: ListLayoutPage; list: ReactNode; gallery: ReactNode }) {
  const saved = useContext(SavedListLayoutsContext)
  const layout = useSyncExternalStore(
    subscribeNever,
    () => readSavedListLayout(page),
    () => saved?.[page] ?? "list"
  )
  return layout === "gallery" ? gallery : list
}

const ListLayoutContext = createContext<{ layout: ListLayout; setLayout: (layout: ListLayout) => void } | null>(null)

/**
 * List/Gallery layout for a page, shared by its toolbar toggle and the lists
 * below it. Switching is client-side (every list already has its data); the
 * choice is saved to `page`'s cookie so the next visit opens in it.
 */
export function ListLayoutProvider({
  page,
  initial,
  children,
}: {
  page: ListLayoutPage
  initial: ListLayout
  children: ReactNode
}) {
  const [layout, setLayoutState] = useState(initial)
  function setLayout(next: ListLayout) {
    setLayoutState(next)
    saveListLayout(page, next)
  }
  return <ListLayoutContext.Provider value={{ layout, setLayout }}>{children}</ListLayoutContext.Provider>
}

export function useListLayout() {
  const ctx = useContext(ListLayoutContext)
  if (!ctx) throw new Error("useListLayout must be used within ListLayoutProvider")
  return ctx
}

/**
 * The list/gallery switch in a FluidToolbar, inside ListLayoutProvider. On the narrowest toolbar rows (under 312px — phones
 * under ~340px wide) the two-option toggle folds into one button that switches to the other
 * layout, so a staff toolbar's six controls still share one row.
 */
export function ListLayoutToggle() {
  const { layout, setLayout } = useListLayout()
  const next = layout === "list" ? "gallery" : "list"
  const nextLabel = next === "list" ? "List view" : "Gallery view"
  return (
    <div className="flex shrink-0">
      <button
        type="button"
        onClick={() => setLayout(next)}
        aria-label={nextLabel}
        className={`${toolbarIconButtonClass} @[19.5rem]/toolbar:hidden`}
      >
        <AppIcon name={next} className="h-4 w-4 shrink-0" />
        <HoverDetail label={nextLabel} />
      </button>
      <div className="hidden @[19.5rem]/toolbar:block">
        <SegmentedToggle
          selectedIndex={layout === "list" ? 0 : 1}
          className="h-[42px] shrink-0 rounded-lg border border-border bg-background"
        >
          {(["list", "gallery"] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setLayout(value)}
              aria-label={value === "list" ? "List view" : "Gallery view"}
              aria-pressed={layout === value}
              className={"group relative " + segmentedIconOptionClass(layout === value)}
            >
              <AppIcon name={value} className={segmentedIconClass} strokeWidth={segmentedIconStroke} />
              <HoverDetail label={value === "list" ? "List" : "Gallery"} />
            </button>
          ))}
        </SegmentedToggle>
      </div>
    </div>
  )
}
