"use client"

import { createContext, useContext } from "react"
import HoverDetail from "@/components/ui/HoverDetail"

/** Opens the practices list's slide-over drawer (below md); null outside the practices workspace. */
export const PracticesDrawerContext = createContext<(() => void) | null>(null)

/**
 * Marks a page's own drawer button, so the workspace's fallback one (for pages without a
 * title to sit beside, like the empty state) hides itself with CSS — no flash before hydration.
 */
export const DRAWER_BUTTON_ATTR = "data-practices-drawer-button"

export function SidebarIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M9 3v18" />
    </svg>
  )
}

/**
 * The practices list's drawer button beside a practice's title, on narrow screens only (from md
 * up the list is a sidebar column with its own show/hide control).
 */
export default function PracticesDrawerButton({ className = "" }: { className?: string }) {
  const openDrawer = useContext(PracticesDrawerContext)
  if (!openDrawer) return null
  return (
    <button
      type="button"
      onClick={openDrawer}
      aria-label="Practices"
      {...{ [DRAWER_BUTTON_ATTR]: "" }}
      className={`group relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-foreground-secondary transition-colors hover:bg-fill hover:text-foreground md:hidden ${className}`}
    >
      <SidebarIcon className="h-[18px] w-[18px]" />
      <HoverDetail label="Practices" />
    </button>
  )
}
