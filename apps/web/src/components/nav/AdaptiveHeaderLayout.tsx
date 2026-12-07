"use client"

import { useLayoutEffect, useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import AthleteViewToggle from "@/components/athlete/AthleteViewToggle"
import RunScraperButton from "@/components/scraper/RunScraperButton"
import MobileNavMenu from "@/components/nav/MobileNavMenu"
import type { StaffTitle } from "@swimbuzz/shared"

type NavLink = { href: string; label: string; icon: ReactNode; prefetch?: boolean }
/**
 * Widest first: everything with text; the staff controls compact; then the compact logo too. Nav
 * links always show their labels; when even that doesn't fit, they move into the hamburger menu.
 */
type HeaderMode = "full" | "staff-compact" | "logo-only" | "menu"

type Props = {
  brand: ReactNode
  compactBrand: ReactNode
  utilities: ReactNode
  links: readonly NavLink[]
  /** The signed-in staff member's own title — drives the Athlete View toggle's label. */
  staffTitle: StaffTitle | null
  /** Current state of the ATHLETE_VIEW_COOKIE. */
  athleteViewEnabled: boolean
  showAthleteView: boolean
  showScraper: boolean
}

export default function AdaptiveHeaderLayout({
  brand,
  compactBrand,
  utilities,
  links,
  staffTitle,
  athleteViewEnabled,
  showAthleteView,
  showScraper,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const fullRef = useRef<HTMLDivElement>(null)
  const staffCompactRef = useRef<HTMLDivElement>(null)
  const logoOnlyRef = useRef<HTMLDivElement>(null)
  const [mode, setMode] = useState<HeaderMode>("full")

  useLayoutEffect(() => {
    const container = containerRef.current
    const full = fullRef.current
    const staffCompact = staffCompactRef.current
    const logoOnly = logoOnlyRef.current
    if (!container || !full || !staffCompact || !logoOnly) return

    const updateMode = () => {
      const width = container.clientWidth
      const nextMode: HeaderMode =
        full.scrollWidth <= width
          ? "full"
          : staffCompact.scrollWidth <= width
            ? "staff-compact"
            : logoOnly.scrollWidth <= width
              ? "logo-only"
              : "menu"
      setMode((current) => (current === nextMode ? current : nextMode))
    }

    updateMode()
    const observer = new ResizeObserver(updateMode)
    observer.observe(container)
    observer.observe(full)
    observer.observe(staffCompact)
    observer.observe(logoOnly)
    void document.fonts?.ready.then(updateMode)
    return () => observer.disconnect()
  }, [links, staffTitle, athleteViewEnabled, showAthleteView, showScraper])

  const staffCompact = mode !== "full"
  const menu = mode === "menu"
  const activeBrand = mode === "logo-only" ? compactBrand : brand
  const staffControls = (compact: boolean) => (
    <StaffControls
      staffTitle={staffTitle}
      athleteViewEnabled={athleteViewEnabled}
      showAthleteView={showAthleteView}
      showScraper={showScraper}
      compact={compact}
    />
  )
  // Off-screen copies of each layout, measured to pick the widest that fits.
  const measureClass =
    "pointer-events-none invisible absolute -left-[10000px] top-0 flex w-max items-center gap-3 whitespace-nowrap text-[15px]"

  return (
    <div ref={containerRef} className="flex min-w-0 w-full items-center justify-between gap-3">
      <div className={menu ? "hidden" : "flex min-w-0 flex-1 items-center gap-6"}>
        <div className="shrink-0">{activeBrand}</div>
        <div className="min-w-0 flex-1">
          <PrimaryLinks links={links} />
        </div>
      </div>
      <div className={menu ? "hidden" : "flex shrink-0 items-center gap-3"}>
        {staffControls(staffCompact)}
        {utilities}
      </div>

      {menu ? (
        <div className="flex w-full items-center justify-between gap-3">
          <div className="shrink-0">{compactBrand}</div>
          <div className="flex shrink-0 items-center gap-2">
            <MobileNavMenu links={[...links]} staffTools={staffControls(false)} />
            {utilities}
          </div>
        </div>
      ) : null}

      <div ref={fullRef} aria-hidden="true" className={measureClass}>
        <div>{brand}</div>
        <PrimaryLinks links={links} />
        {staffControls(false)}
        <div className="flex items-center gap-3">{utilities}</div>
      </div>
      <div ref={staffCompactRef} aria-hidden="true" className={measureClass}>
        <div>{brand}</div>
        <PrimaryLinks links={links} />
        {staffControls(true)}
        <div className="flex items-center gap-3">{utilities}</div>
      </div>
      <div ref={logoOnlyRef} aria-hidden="true" className={measureClass}>
        <div>{compactBrand}</div>
        <PrimaryLinks links={links} />
        {staffControls(true)}
        <div className="flex items-center gap-3">{utilities}</div>
      </div>
    </div>
  )
}

function PrimaryLinks({ links }: { links: readonly NavLink[] }) {
  const pathname = usePathname()
  return (
    <div className="flex shrink-0 items-center gap-5 text-[15px] text-foreground-secondary">
      {links.map((link) => {
        const active = pathname === link.href || pathname.startsWith(`${link.href}/`)
        return (
          <Link
            key={link.href}
            href={link.href}
            prefetch={link.prefetch}
            aria-current={active ? "page" : undefined}
            className={
              "group relative -mb-4 inline-flex h-9 shrink-0 items-center gap-1.5 border-b-2 pb-4 transition-colors " +
              (active
                ? "border-primary font-medium text-foreground"
                : "border-transparent text-foreground-secondary hover:text-foreground")
            }
          >
            {link.icon}
            <span>{link.label}</span>
          </Link>
        )
      })}
    </div>
  )
}

function StaffControls({ staffTitle, athleteViewEnabled, showAthleteView, showScraper, compact }: {
  staffTitle: StaffTitle | null
  athleteViewEnabled: boolean
  showAthleteView: boolean
  showScraper: boolean
  compact: boolean
}) {
  if (!showAthleteView && !showScraper) return null
  return (
    <div className="flex shrink-0 items-center gap-3">
      {showAthleteView && staffTitle ? (
        <AthleteViewToggle staffTitle={staffTitle} athleteViewEnabled={athleteViewEnabled} compact={compact} />
      ) : null}
      {showScraper ? <RunScraperButton compact={compact} /> : null}
    </div>
  )
}
