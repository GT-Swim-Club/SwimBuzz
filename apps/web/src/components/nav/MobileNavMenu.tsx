"use client"

import { useEffect, useState, type ReactNode } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEscapeToClose } from "@/lib/use-escape-to-close"
import { usePresence } from "@/lib/use-presence"

const DRAWER_MS = 300

type NavLink = {
  href: string
  label: string
  icon: ReactNode
  prefetch?: boolean
}

export default function MobileNavMenu({
  links,
  staffTools,
}: {
  links: NavLink[]
  staffTools?: ReactNode
}) {
  return <DrawerNavMenu links={links} staffTools={staffTools} />
}

function useBodyScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.body.style.overflow = prev
    }
  }, [active])
}

function NavMenuContents({
  links,
  staffTools,
  onNavigate,
}: {
  links: NavLink[]
  staffTools?: ReactNode
  onNavigate: () => void
}) {
  const pathname = usePathname()
  return (
    <>
      <ul className="space-y-1">
        {links.map((link) => {
          const active = pathname === link.href || pathname.startsWith(`${link.href}/`)
          return (
            <li key={link.href}>
              <Link
                href={link.href}
                prefetch={link.prefetch}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={
                  "flex items-center gap-3 whitespace-nowrap rounded-lg px-3 py-3 text-[15px] transition-colors " +
                  (active
                    ? "bg-primary-bg font-medium text-accent"
                    : "text-foreground hover:bg-background-hover")
                }
              >
                {link.icon}
                {link.label}
              </Link>
            </li>
          )
        })}
      </ul>

      {staffTools ? (
        <div className="mt-3 space-y-2 border-t border-border-secondary px-1 pt-3">
          <p className="px-2 text-xs font-medium uppercase tracking-wide text-foreground-tertiary">
            Staff tools
          </p>
          <div className="flex flex-col items-stretch gap-2 px-1">{staffTools}</div>
        </div>
      ) : null}
    </>
  )
}

const TRIGGER_CLASS =
  "flex h-10 w-10 items-center justify-center rounded-lg border border-border-secondary text-foreground transition-colors hover:bg-fill-secondary"

/** Full-height drawer sliding in from the right, closed from its page-side edge. */
function DrawerNavMenu({ links, staffTools }: { links: NavLink[]; staffTools?: ReactNode }) {
  const [open, setOpen] = useState(false)
  const { mounted, visible } = usePresence(open, DRAWER_MS)
  const show = () => setOpen(true)
  const hide = () => setOpen(false)

  useEscapeToClose(open, hide)
  useBodyScrollLock(mounted)

  return (
    <div>
      <button
        type="button"
        onClick={show}
        aria-expanded={open}
        aria-controls="mobile-nav-drawer"
        aria-label="Open menu"
        className={TRIGGER_CLASS}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-5 w-5"
          aria-hidden
        >
          <line x1="4" x2="20" y1="6" y2="6" />
          <line x1="4" x2="20" y1="12" y2="12" />
          <line x1="4" x2="20" y1="18" y2="18" />
        </svg>
      </button>

      {mounted ? (
        <div className="fixed inset-0 z-50">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Close menu"
            className={
              "absolute inset-0 bg-black/40 transition-opacity ease-out motion-reduce:transition-none " +
              (visible ? "opacity-100" : "opacity-0")
            }
            style={{ transitionDuration: `${DRAWER_MS}ms` }}
            onClick={hide}
          />
          {/* The usual nav drawer width: the window less 56px (a strip of page left to tap to
              close), up to 360px. */}
          <div
            id="mobile-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation"
            style={{ transitionDuration: `${DRAWER_MS}ms` }}
            className={
              "absolute inset-y-0 right-0 flex w-[min(22.5rem,calc(100vw-3.5rem))] flex-col border-l border-border bg-background-drawer shadow-xl transition-transform ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none " +
              (visible ? "translate-x-0" : "translate-x-full")
            }
          >
            {/* Close sits on the drawer's left edge, the side nearest the page. */}
            <div className="flex items-center gap-2 border-b border-border-secondary pb-2 pl-2.5 pr-4 pt-3">
              <button
                type="button"
                onClick={hide}
                aria-label="Close menu"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-foreground-secondary hover:bg-fill-secondary"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-5 w-5"
                  aria-hidden
                >
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
              <p className="text-sm font-semibold text-foreground">Menu</p>
            </div>

            <nav className="flex-1 overflow-y-auto px-2 pb-3 pt-1.5">
              <NavMenuContents links={links} staffTools={staffTools} onNavigate={hide} />
            </nav>
          </div>
        </div>
      ) : null}
    </div>
  )
}
