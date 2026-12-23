"use client"

import { useState, type ReactNode } from "react"
import Link from "next/link"
import Modal, { ModalFooter } from "@/components/ui/Modal"
import { downloadBlob } from "@/components/ui/export-menu"
import { athletePath } from "@/lib/slug"
import type { HytekEntriesCheck } from "@/lib/meet/hytek-entries"

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function IssueList({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-1.5 text-sm font-medium text-foreground">{title}</h3>
      <ul className="max-h-60 overflow-y-auto rounded-lg border border-border text-sm">{children}</ul>
    </section>
  )
}

const ITEM = "border-b border-border px-3 py-2 last:border-b-0"

/** Staff dialog: checks the meet's entries, then downloads them as a Hy-Tek file. */
export default function ExportHytekEntriesButton({
  meetId,
  trigger,
}: {
  meetId: string
  trigger: (open: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [check, setCheck] = useState<HytekEntriesCheck | null>(null)
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const endpoint = `/api/meets/${meetId}/hytek-entries`

  async function openDialog() {
    setOpen(true)
    setCheck(null)
    setError(null)
    try {
      const res = await fetch(`${endpoint}?check=1`)
      if (!res.ok) throw new Error()
      setCheck((await res.json()) as HytekEntriesCheck)
    } catch {
      setError("Couldn't check the entries. Close this and try again.")
    }
  }

  async function download() {
    setDownloading(true)
    setError(null)
    try {
      const res = await fetch(endpoint)
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string; check?: HytekEntriesCheck } | null
        if (data?.check) setCheck(data.check)
        throw new Error(data?.error ?? "Couldn't export the entries.")
      }
      // Named like a Team Manager export, which meet hosts expect.
      const name = res.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1]
      downloadBlob(await res.blob(), name ?? "Entries.zip")
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't export the entries.")
    } finally {
      setDownloading(false)
    }
  }

  const blocked = !check || check.athletes.length > 0 || check.problems.length > 0

  return (
    <>
      {trigger(() => void openDialog())}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        closeDisabled={downloading}
        title="Export Hy-Tek Entries"
        description="Individual entries and published relays, as a file the meet host imports into Meet Manager."
        maxWidth="md"
        footer={
          <ModalFooter>
            <button
              type="button"
              onClick={() => setOpen(false)}
              disabled={downloading}
              className="flex-1 rounded-lg border border-border-secondary px-4 py-2.5 text-sm font-medium hover:bg-fill-secondary"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void download()}
              disabled={blocked || downloading}
              className="flex-1 rounded-lg border border-primary bg-primary-bg px-4 py-2.5 text-sm font-medium text-accent hover:bg-primary-bg-hover disabled:opacity-50"
            >
              {downloading ? "Exporting…" : "Export"}
            </button>
          </ModalFooter>
        }
      >
        {!check && !error ? (
          <div role="status" aria-label="Checking entries" className="space-y-2">
            <div className="h-5 w-2/3 animate-pulse rounded bg-fill-secondary" />
            <div className="h-24 animate-pulse rounded-lg bg-fill-secondary" />
          </div>
        ) : null}
        {check ? (
          <>
            <p className="text-sm text-foreground-secondary">
              {[
                count(check.swimmers, "swimmer", "swimmers"),
                count(check.individuals, "individual entry", "individual entries"),
                count(check.relays, "relay", "relays"),
              ].join(" · ")}
            </p>
            {check.problems.length > 0 ? (
              <IssueList title="Fix before exporting">
                {check.problems.map((problem) => (
                  <li key={problem} className={ITEM}>
                    {problem}
                  </li>
                ))}
              </IssueList>
            ) : null}
            {check.athletes.length > 0 ? (
              <IssueList title={`${count(check.athletes.length, "athlete is", "athletes are")} missing details`}>
                {check.athletes.map((athlete, i) => (
                  <li key={athlete.slug ?? `${athlete.name}-${i}`} className={`${ITEM} flex items-baseline justify-between gap-3`}>
                    {athlete.slug ? (
                      <Link href={athletePath(athlete.slug)} className="min-w-0 truncate hover:text-primary">
                        {athlete.name}
                      </Link>
                    ) : (
                      <span className="min-w-0 truncate">{athlete.name}</span>
                    )}
                    <span className="shrink-0 text-xs text-foreground-secondary">{athlete.missing.join(", ")}</span>
                  </li>
                ))}
              </IssueList>
            ) : null}
            {check.warnings.length > 0 ? (
              <IssueList title="Worth checking">
                {check.warnings.map((warning) => (
                  <li key={warning} className={`${ITEM} text-foreground-secondary`}>
                    {warning}
                  </li>
                ))}
              </IssueList>
            ) : null}
          </>
        ) : null}
        {error ? <p className="text-sm text-error">{error}</p> : null}
      </Modal>
    </>
  )
}
