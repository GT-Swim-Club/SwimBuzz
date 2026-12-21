"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

export default function SignInHeaderButton() {
  const pathname = usePathname()
  if (pathname === "/signin") return null

  return (
    <Link
      href="/signin"
      className="inline-flex items-center rounded-lg border border-primary bg-primary-bg px-3.5 py-2 text-sm font-medium text-accent transition-colors hover:bg-primary-bg-hover"
    >
      Sign in
    </Link>
  )
}
