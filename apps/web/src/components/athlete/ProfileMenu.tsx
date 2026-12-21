"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { signOut } from "next-auth/react"
import Modal, { ModalFooter } from "@/components/ui/Modal"
import { ATHLETE_VIEW_COOKIE } from "@/lib/athlete/athlete-view"
import { AppIcon } from "@/components/ui/AppIcon"
import StaffBadge from "@/components/ui/StaffBadge"
import type { StaffTitle } from "@swimbuzz/shared"
import { useEscapeToClose } from "@/lib/use-escape-to-close"
import { menuMotion, useMenuPresence } from "@/app/meets/[id]/MeetMenu"

function initialsFromName(name?: string | null, email?: string | null) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
  }
  if (parts.length === 1 && parts[0].length > 0) {
    return parts[0].slice(0, 2).toUpperCase()
  }
  const local = (email ?? "").split("@")[0]
  return (local.slice(0, 2) || "?").toUpperCase()
}

export default function ProfileMenu({
  name,
  email,
  image,
  roleLabel,
  staffTitle,
  rosterProfileHref,
  swimCloudProfileHrefs,
}: {
  name?: string | null
  email?: string | null
  image?: string | null
  roleLabel: string
  staffTitle?: StaffTitle | null
  rosterProfileHref: string | null
  /** Main SwimCloud profile first, then the 2nd one if any. */
  swimCloudProfileHrefs: string[]
}) {
  const [open, setOpen] = useState(false)
  const [signOutOpen, setSignOutOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const initials = initialsFromName(name, email)
  // Fades and scales in and out from the avatar's corner, like the app's other dropdowns.
  const menu = useMenuPresence(open)

  async function handleSignOut() {
    setSigningOut(true)
    document.cookie = `${ATHLETE_VIEW_COOKIE}=; path=/; max-age=0; SameSite=Lax`
    await signOut({ callbackUrl: "/" })
  }

  function clearCloseTimer() {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
  }

  function openMenu() {
    clearCloseTimer()
    setOpen(true)
  }

  function scheduleClose() {
    clearCloseTimer()
    closeTimer.current = setTimeout(() => setOpen(false), 120)
  }

  function closeMenu() {
    clearCloseTimer()
    setOpen(false)
  }

  useEffect(() => () => clearCloseTimer(), [])

  useEscapeToClose(open, closeMenu)

  useEffect(() => {
    if (!open) return

    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        closeMenu()
      }
    }

    document.addEventListener("pointerdown", onPointerDown)
    return () => document.removeEventListener("pointerdown", onPointerDown)
  }, [open])

  return (
    <>
      <div
        ref={rootRef}
        className="relative"
        // Hover opens it for a mouse only: a tap also sends hover events, and opening on those and
        // then toggling on the click shut it again straight away on phones.
        onPointerEnter={(event) => event.pointerType === "mouse" && openMenu()}
        onPointerLeave={(event) => event.pointerType === "mouse" && scheduleClose()}
      >
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label="Open profile menu"
          className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border border-border-secondary bg-primary/10 text-sm font-medium text-accent transition-opacity hover:opacity-90"
        >
          {image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
          ) : (
            <span aria-hidden>{initials}</span>
          )}
        </button>

        {menu.mounted ? (
          <div className={`absolute right-0 z-50 pt-2 ${menuMotion(menu.visible)}`}>
            <div
              role="menu"
              className="w-56 overflow-hidden rounded-xl border border-border-secondary bg-background shadow-lg"
            >
              <div className="border-b border-border-secondary px-3 py-2.5">
                <p className="truncate text-sm font-medium text-foreground">
                  {name || "Account"}
                  {staffTitle && <StaffBadge title={staffTitle} />}
                </p>
                <p className="truncate text-xs text-foreground-secondary">
                  {email || roleLabel}
                </p>
                {email ? (
                  <p className="mt-0.5 truncate text-xs text-foreground-tertiary">
                    {roleLabel}
                  </p>
                ) : null}
              </div>

              <div className="py-1">
                {rosterProfileHref ? (
                  <Link
                    href={rosterProfileHref}
                    role="menuitem"
                    onClick={closeMenu}
                    className="flex items-center gap-2.5 px-3 py-2 text-sm text-foreground-secondary hover:bg-fill-secondary"
                  >
                    <AppIcon name="user" className="h-4 w-4 shrink-0 text-foreground-tertiary" />
                    Profile
                  </Link>
                ) : null}
                {swimCloudProfileHrefs.map((href, index) => (
                  <a
                    key={href}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    role="menuitem"
                    onClick={closeMenu}
                    className="flex items-center gap-2.5 px-3 py-2 text-sm text-foreground-secondary hover:bg-fill-secondary"
                  >
                    <AppIcon name="externalLink" className="h-4 w-4 shrink-0 text-foreground-tertiary" />
                    {index ? "2nd SwimCloud" : "SwimCloud"}
                  </a>
                ))}
                <Link
                  href="/settings"
                  role="menuitem"
                  onClick={closeMenu}
                  className="flex items-center gap-2.5 px-3 py-2 text-sm text-foreground-secondary hover:bg-fill-secondary"
                >
                  <AppIcon name="settings" className="h-4 w-4 shrink-0 text-foreground-tertiary" />
                  Settings
                </Link>
              </div>

              <div className="border-t border-border-secondary py-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    closeMenu()
                    setSignOutOpen(true)
                  }}
                  className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-foreground-secondary hover:bg-fill-secondary"
                >
                  <AppIcon name="logOut" className="h-4 w-4 shrink-0 text-foreground-tertiary" />
                  Sign Out
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <Modal
        open={signOutOpen}
        onClose={() => !signingOut && setSignOutOpen(false)}
        closeDisabled={signingOut}
        title="Sign Out"
        description="Are you sure you want to sign out of SwimBuzz?"
        maxWidth="sm"
        footer={
          <ModalFooter>
            <button
              type="button"
              onClick={() => setSignOutOpen(false)}
              disabled={signingOut}
              className="flex-1 rounded-lg border border-border-secondary px-4 py-2.5 text-sm font-medium hover:bg-fill-secondary disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="flex-1 rounded-lg border border-primary bg-primary-bg px-4 py-2.5 text-sm font-medium text-accent hover:bg-primary-bg-hover disabled:opacity-50"
            >
              {signingOut ? "Signing Out…" : "Sign Out"}
            </button>
          </ModalFooter>
        }
      />
    </>
  )
}
