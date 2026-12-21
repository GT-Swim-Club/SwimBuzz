"use client"

import { useEffect, useRef, useState, type MouseEvent } from "react"
import Image from "next/image"

const OUTLOOK_WEB_URL = "https://outlook.office.com/mail/"
/** The Outlook app's URL scheme (iOS and Android). */
const OUTLOOK_APP_URL = "ms-outlook://"
/** Still on this page this long after asking for the app means it isn't installed. */
const APP_OPEN_TIMEOUT_MS = 1500

function isPhoneOrTablet() {
  const ua = navigator.userAgent
  // iPadOS reports itself as a Mac; a touch screen gives it away.
  return /iPhone|iPad|iPod|Android/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
}

/**
 * Shortcut to GT's Outlook inbox from the OTP code step. On phones it opens the Outlook app; a page
 * can't tell whether the app is installed, so if nothing takes over within a moment the button
 * becomes a link to Outlook on the web instead. The web inbox always opens in a new tab, so the
 * code step stays put. Computers go straight to the web inbox.
 */
export default function OpenOutlookButton() {
  const [appMissing, setAppMissing] = useState(false)
  const cleanupRef = useRef<(() => void) | null>(null)

  useEffect(() => () => cleanupRef.current?.(), [])

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    if (appMissing || !isPhoneOrTablet()) return
    event.preventDefault()
    cleanupRef.current?.()

    // The app opening sends this page to the background; if it never does, the app isn't there.
    let left = false
    const onHide = () => {
      if (document.hidden) left = true
    }
    const onBlur = () => {
      left = true
    }
    const timer = setTimeout(() => {
      cleanup()
      if (!left && !document.hidden) setAppMissing(true)
    }, APP_OPEN_TIMEOUT_MS)
    function cleanup() {
      clearTimeout(timer)
      document.removeEventListener("visibilitychange", onHide)
      window.removeEventListener("pagehide", onBlur)
      window.removeEventListener("blur", onBlur)
      cleanupRef.current = null
    }
    cleanupRef.current = cleanup
    document.addEventListener("visibilitychange", onHide)
    window.addEventListener("pagehide", onBlur)
    window.addEventListener("blur", onBlur)

    window.location.href = OUTLOOK_APP_URL
  }

  return (
    <a
      href={OUTLOOK_WEB_URL}
      target="_blank"
      rel="noopener noreferrer"
      onClick={handleClick}
      className="inline-flex w-full items-center justify-center gap-3 rounded-xl border border-border bg-background px-5 py-3 text-[15px] font-medium text-foreground shadow-sm transition-colors hover:bg-fill-secondary"
    >
      <Image
        src="/outlook-icon.png"
        alt=""
        width={20}
        height={20}
        className="h-5 w-5 shrink-0"
      />
      {appMissing ? "Open Outlook on the web" : "Open Outlook"}
    </a>
  )
}
