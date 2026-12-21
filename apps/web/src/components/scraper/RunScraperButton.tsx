"use client"

import { useScraperUi } from "@/components/scraper/ScraperUiProvider"

function ScraperIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <path d="M7 8h.01M7 12h.01M7 16h.01" />
      <path d="M11 8h6M11 12h6M11 16h4" />
    </svg>
  )
}

/** `size="large"` matches the hamburger menu's bigger rows. */
export default function RunScraperButton({ size = "default" }: { size?: "default" | "large" }) {
  const large = size === "large"
  const { connected, loading, openRunScraper } = useScraperUi()
  const statusClass = loading
    ? "bg-fill"
    : connected
      ? "bg-success motion-safe:animate-pulse"
      : "bg-warning"

  return (
    <button
      type="button"
      onClick={openRunScraper}
      className={
        "inline-flex items-center justify-center rounded-lg border transition-colors " +
        (large ? "h-10" : "h-9") + " gap-2 px-3 text-xs" +
        (connected
          ? " border-success-border bg-success-bg text-success-text hover:border-success"
          : " border-border-secondary bg-background text-foreground hover:border-border hover:bg-fill-secondary dark:bg-background dark:hover:border-border dark:hover:bg-fill")
      }
    >
      <span className={`relative flex shrink-0 items-center justify-center h-4 w-4`}>
        <ScraperIcon className="h-4 w-4" />
        <span className={`absolute -right-1 -top-1 h-1.5 w-1.5 rounded-full ring-2 ring-background ${statusClass}`} aria-hidden="true" />
      </span>
      <span>Scraper</span>
    </button>
  )
}
