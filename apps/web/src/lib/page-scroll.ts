export type PageScrollArea = {
  /** The element whose scrollTop/scrollTo move the page. */
  scroller: Element
  /** Top of the visible page area in the window (just under the nav). */
  top: number
  /** Height of the visible page area. */
  height: number
  /** What a `position: sticky` top must add to clear the nav. */
  stickyOffset: number
  /** Whether the document itself scrolls (phones). */
  documentScrolls: boolean
}

/**
 * Where the page scrolls. On phones the document does, since Safari only condenses its toolbar
 * for that; on wider screens `#page-scroll` scrolls under a fixed nav (see app/layout.tsx).
 */
export function getPageScrollArea(): PageScrollArea | null {
  const main = document.getElementById("page-scroll")
  if (!main) return null
  if (getComputedStyle(main).overflowY !== "visible") {
    return {
      scroller: main,
      top: main.getBoundingClientRect().top,
      height: main.clientHeight,
      stickyOffset: 0,
      documentScrolls: false,
    }
  }
  const navHeight = document.getElementById("site-nav")?.offsetHeight ?? 0
  return {
    scroller: document.scrollingElement ?? document.documentElement,
    top: navHeight,
    height: window.innerHeight - navHeight,
    stickyOffset: navHeight,
    documentScrolls: true,
  }
}
