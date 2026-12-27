const DEFAULT_PATH = "/athletes"
/** Stands in for this site when reading a bare path. */
const HERE = "http://here.invalid"

/**
 * Where to go after signing in: the page someone was headed to, if it's one of ours, else the roster.
 * `host` is the one they're on, for addresses given in full.
 */
export function callbackPath(raw: string | string[] | undefined, host?: string | null): string {
  if (typeof raw !== "string" || !raw) return DEFAULT_PATH
  try {
    // Reads "//elsewhere.com" and the like as the other sites they are.
    const url = new URL(raw, HERE)
    if (url.origin !== HERE && (!/^https?:$/.test(url.protocol) || url.host !== host)) return DEFAULT_PATH
    if (/^\/(signin|api)(\/|$)/.test(url.pathname) || url.pathname.startsWith("//")) return DEFAULT_PATH
    return url.pathname + url.search + url.hash
  } catch {
    return DEFAULT_PATH
  }
}
