"use client"

import { useLayoutEffect, useRef } from "react"
import { LedgerIcon } from "@/components/meet/Ledger"

/** The meet layout's columns stack at this width and below (ResizableSidebarLayout). */
const STACKED_MAX = 900

/**
 * Where the roster summary goes before the meet's entries or sheets are imported. Beside the
 * sidebar it runs down to the bottom of the window (keeping the page's bottom padding), or to the
 * bottom of the sidebar when that's longer, so there's no empty band under it; stacked on a phone
 * it keeps its own size.
 */
export default function RosterSummaryPlaceholder({ intrasquad = false }: { intrasquad?: boolean }) {
  const ref = useRef<HTMLElement>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    // The sidebar: the first column of the layout row this box's column sits in.
    const sidebar = el.parentElement?.parentElement?.firstElementChild as HTMLElement | null

    // The page scrolls inside an element (the app's body), not the window.
    const scrollerOf = (node: HTMLElement) => {
      for (let p = node.parentElement; p; p = p.parentElement) {
        if (/(auto|scroll)/.test(getComputedStyle(p).overflowY)) return p
      }
      return document.documentElement
    }
    const scroller = scrollerOf(el)

    const fit = () => {
      el.style.height = ""
      if (window.innerWidth <= STACKED_MAX) return
      // The page's own bottom padding between the box and the end of the scroll area.
      let gap = 0
      for (let p = el.parentElement; p && p !== scroller; p = p.parentElement) {
        const cs = getComputedStyle(p)
        gap += parseFloat(cs.paddingBottom) + parseFloat(cs.marginBottom)
      }
      const box = el.getBoundingClientRect()
      // The document's own rect moves with its scroll, so it counts from the viewport's top instead.
      const viewTop = scroller === document.documentElement ? 0 : scroller.getBoundingClientRect().top
      const top = box.top - viewTop + scroller.scrollTop
      const toWindowBottom = scroller.clientHeight - top - gap
      const toSidebarBottom = sidebar ? sidebar.getBoundingClientRect().bottom - box.top : 0
      const height = Math.max(toWindowBottom, toSidebarBottom)
      if (height > el.offsetHeight) el.style.height = `${height}px`
    }

    fit()
    window.addEventListener("resize", fit)
    // Re-fit when anything above the box changes size and moves it (the meet's title fitting
    // itself to one line after hydrating, a banner loading), when the scroll area resizes, and when
    // the sidebar grows or shrinks.
    const observer = new ResizeObserver(fit)
    observer.observe(scroller)
    if (sidebar) observer.observe(sidebar)
    for (let n = el.parentElement?.parentElement; n && n !== scroller; n = n.parentElement) {
      for (let s = n.previousElementSibling; s; s = s.previousElementSibling) observer.observe(s)
    }
    let cancelled = false
    void document.fonts?.ready.then(() => {
      if (!cancelled) fit()
    })
    return () => {
      cancelled = true
      window.removeEventListener("resize", fit)
      observer.disconnect()
    }
  }, [])

  return (
    <section
      ref={ref}
      className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-xl border border-border bg-background px-6 py-12 text-center"
    >
      <span className="grid h-11 w-11 place-items-center rounded-full border border-primary/30 bg-primary/10 text-accent">
        <LedgerIcon name="fileList" className="h-5 w-5" />
      </span>
      <div className="max-w-sm space-y-1">
        <p className="text-base font-semibold text-foreground">{intrasquad ? "No heat sheet yet" : "No entries yet"}</p>
        <p className="text-sm text-foreground-secondary">
          {intrasquad
            ? "The team summary shows up here once it's final."
            : "The team summary shows up here once the meet's entries, psych sheet or heat sheet are imported."}
        </p>
      </div>
    </section>
  )
}
