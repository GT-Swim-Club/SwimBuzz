"use client"

import { useSyncExternalStore } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  buildFullPath,
  getBackTarget,
  isSafeInternalPath,
} from "@/lib/navigation-history"

type BackLinkProps = {
  fallbackHref: string
  fallbackLabel: string
  className?: string
}

const subscribeToNothing = () => () => {}

/** Where "back" leads from the current page, recorded in session storage; null if nowhere safe. */
function storedBackTarget(): { href: string; label: string } | null {
  const current = buildFullPath(window.location.pathname, window.location.search.replace(/^\?/, ""))
  const target = getBackTarget(current)
  return target && target.href !== current && isSafeInternalPath(target.href) ? target : null
}

/** The stored target as one string, so React can compare snapshots ("" when there's none). */
function storedBackTargetKey(): string {
  const target = storedBackTarget()
  return target ? `${target.href}\u0000${target.label}` : ""
}

export default function BackLink({ fallbackHref, fallbackLabel, className }: BackLinkProps) {
  const router = useRouter()
  // Session storage only exists in the browser, so the server (and hydration) use the fallback.
  const storedKey = useSyncExternalStore(subscribeToNothing, storedBackTargetKey, () => "")
  const [storedHref, storedLabel] = storedKey ? storedKey.split("\u0000") : []
  const href = storedHref ?? fallbackHref
  const label = storedLabel ?? fallbackLabel

  function handleClick(e: React.MouseEvent<HTMLAnchorElement>) {
    const current = buildFullPath(
      window.location.pathname,
      window.location.search.replace(/^\?/, "")
    )
    const target = getBackTarget(current)
    const destination =
      target && target.href !== current && isSafeInternalPath(target.href)
        ? target.href
        : href !== fallbackHref
          ? href
          : null

    if (destination) {
      e.preventDefault()
      router.push(destination)
    }
  }

  return (
    <Link href={href} onClick={handleClick} className={className}>
      ← {label}
    </Link>
  )
}
