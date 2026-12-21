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
 * Widest first: everything with text; then the compact logo. Nav links and staff controls always
 * show their labels; when even that doesn't fit, they move into the hamburger menu, which frees
 * room for the full logo again (the compact one only when even that doesn't fit).
 */
type HeaderMode = "full" | "logo-only" | "menu"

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
  const logoOnlyRef = useRef<HTMLDivElement>(null)
  const menuFullRef = useRef<HTMLDivElement>(null)
  const [mode, setMode] = useState<HeaderMode>("full")
  const [menuFullBrand, setMenuFullBrand] = useState(true)

  useLayoutEffect(() => {
    const container = containerRef.current
    const full = fullRef.current
    const logoOnly = logoOnlyRef.current
    const menuFull = menuFullRef.current
    if (!container || !full || !logoOnly || !menuFull) return

    const updateMode = () => {
      const width = container.clientWidth
      const nextMode: HeaderMode =
        full.scrollWidth <= width
          ? "full"
          : logoOnly.scrollWidth <= width
            ? "logo-only"
            : "menu"
      setMode((current) => (current === nextMode ? current : nextMode))
      setMenuFullBrand(menuFull.scrollWidth <= width)
    }

    updateMode()
    const observer = new ResizeObserver(updateMode)
    observer.observe(container)
    observer.observe(full)
    observer.observe(logoOnly)
    observer.observe(menuFull)
    void document.fonts?.ready.then(updateMode)
    return () => observer.disconnect()
  }, [links, staffTitle, athleteViewEnabled, showAthleteView, showScraper])

  const menu = mode === "menu"
  const activeBrand = mode === "logo-only" ? compactBrand : brand
  const staffControls = (stacked = false) => (
    <StaffControls
      staffTitle={staffTitle}
      athleteViewEnabled={athleteViewEnabled}
      showAthleteView={showAthleteView}
      showScraper={showScraper}
      stacked={stacked}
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
        {staffControls()}
        {utilities}
      </div>

      {menu ? (
        <div className="flex w-full items-center justify-between gap-3">
          <div className="shrink-0">{menuFullBrand ? brand : compactBrand}</div>
          <div className="flex shrink-0 items-center gap-2">
            <MobileNavMenu links={[...links]} staffTools={staffControls(true)} />
            {utilities}
          </div>
        </div>
      ) : null}

      <div ref={fullRef} aria-hidden="true" className={measureClass}>
        <div>{brand}</div>
        <PrimaryLinks links={links} />
        {staffControls()}
        <div className="flex items-center gap-3">{utilities}</div>
      </div>
      <div ref={logoOnlyRef} aria-hidden="true" className={measureClass}>
        <div>{compactBrand}</div>
        <PrimaryLinks links={links} />
        {staffControls()}
        <div className="flex items-center gap-3">{utilities}</div>
      </div>
      {/* The menu layout with the full logo; the box stands in for the hamburger button. */}
      <div ref={menuFullRef} aria-hidden="true" className={`${measureClass} justify-between`}>
        <div>{brand}</div>
        <div className="flex items-center gap-2">
          <div className="h-10 w-10" />
          {utilities}
        </div>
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

function StaffControls({ staffTitle, athleteViewEnabled, showAthleteView, showScraper, stacked }: {
  staffTitle: StaffTitle | null
  athleteViewEnabled: boolean
  showAthleteView: boolean
  showScraper: boolean
  /** One control per line, for the hamburger menu. */
  stacked: boolean
}) {
  if (!showAthleteView && !showScraper) return null
  return (
    <div
      // In the menu drawer they share a row while it's wide enough and wrap only when it isn't.
      className={stacked ? "flex flex-wrap items-center gap-3" : "flex shrink-0 items-center gap-3"}
    >
      {showAthleteView && staffTitle ? (
        <AthleteViewToggle staffTitle={staffTitle} athleteViewEnabled={athleteViewEnabled} size={stacked ? "large" : "default"} />
      ) : null}
      {showScraper ? <RunScraperButton size={stacked ? "large" : "default"} /> : null}
    </div>
  )
}
