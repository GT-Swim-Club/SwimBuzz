"use client"

import type { ReactNode } from "react"
import { useState } from "react"
import Image from "next/image"
import Modal, { ModalFooter } from "@/components/ui/Modal"
import { FileDropzone, FileDropzoneContent, fileDropzoneSurfaceClassName } from "@/components/ui/FileDropzone"
import { SegmentedToggle, segmentedOptionClass } from "@/components/ui/SegmentedToggle"
import { pickSpreadsheet, useGooglePickerReady, type PickedSpreadsheet } from "@/lib/roster/google-picker-client"

type ImportSource = "csv" | "sheets"

type SheetTab = { gid: number; title: string }

/** Coach pairing sent on the re-run after the pairing dialog. */
export type SheetImportPairing = {
  nameMappings?: Record<string, string>
  rejectedNames?: string[]
  paired?: boolean
  /** Import-specific options (e.g. a confirmed column mapping), sent as `fields`. */
  fields?: Record<string, unknown>
}

export type SheetImportRun<T> = (pairing: SheetImportPairing) => Promise<T>

/**
 * Coach dialog: pick a Google Sheet (tab) or CSV for a meet sheet import. On
 * submit it closes and hands `onImport` a runner that POSTs to `endpoint`;
 * the caller drives the import task and any name pairing.
 */
export default function SheetImportButton<T>({
  endpoint,
  title,
  description,
  hint,
  status,
  trigger,
  onImport,
  csvOnly = false,
}: {
  endpoint: string
  title: string
  description: string
  /** Which columns the import reads. */
  hint: ReactNode
  /** Extra content under the hint (e.g. current import + clear); gets `close`. */
  status?: (close: () => void) => ReactNode
  trigger: (open: () => void) => ReactNode
  onImport: (run: SheetImportRun<T>, sourceLabel: string) => void
  /** Only take a CSV upload (no Google Sheets option). */
  csvOnly?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [source, setSource] = useState<ImportSource>(csvOnly ? "csv" : "sheets")
  const [error, setError] = useState<string | null>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [picked, setPicked] = useState<PickedSpreadsheet | null>(null)
  const [tabs, setTabs] = useState<SheetTab[] | null>(null)
  const [selectedGid, setSelectedGid] = useState<number | null>(null)
  const [picking, setPicking] = useState(false)
  const pickerReady = useGooglePickerReady(open && source === "sheets")

  function openDialog() {
    setSource(csvOnly ? "csv" : "sheets")
    setError(null)
    setSelectedFile(null)
    setPicked(null)
    setTabs(null)
    setSelectedGid(null)
    setOpen(true)
  }

  async function handleChooseSheet() {
    setPicking(true)
    setError(null)
    try {
      const result = await pickSpreadsheet()
      if (!result) return // user cancelled the picker

      setPicked(result)
      setTabs(null)
      setSelectedGid(null)

      const res = await fetch("/api/roster/import/sheet/tabs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessToken: result.accessToken, spreadsheetId: result.spreadsheetId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? "Couldn't read that sheet")

      const sheetTabs: SheetTab[] = data.tabs ?? []
      setTabs(sheetTabs)
      setSelectedGid(sheetTabs[0]?.gid ?? null)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't open Google Sheets picker")
    } finally {
      setPicking(false)
    }
  }

  /** Runs the import; re-run with the coach's pairings after the pairing dialog. */
  function buildRunner(): SheetImportRun<T> | null {
    if (source === "sheets") {
      if (!picked || selectedGid == null) return null
      const { accessToken, spreadsheetId } = picked
      const gid = selectedGid
      return async (pairing) => {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accessToken, spreadsheetId, gid, ...pairing }),
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error ?? "Import failed")
        return data as T
      }
    }

    const file = selectedFile
    if (!file) return null
    return async (pairing) => {
      const body = new FormData()
      body.append("file", file, file.name)
      if (pairing.nameMappings) body.append("nameMappings", JSON.stringify(pairing.nameMappings))
      if (pairing.rejectedNames?.length) body.append("rejectedNames", JSON.stringify(pairing.rejectedNames))
      if (pairing.paired) body.append("paired", "true")
      if (pairing.fields) body.append("fields", JSON.stringify(pairing.fields))
      const res = await fetch(endpoint, { method: "POST", body })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? "Import failed")
      return data as T
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const run = buildRunner()
    if (!run) {
      setError(source === "sheets" ? "Choose a Google Sheet first" : "Choose a CSV file first")
      return
    }
    setOpen(false)
    onImport(run, source === "sheets" ? "Google Sheets" : "CSV")
  }

  const canSubmit = source === "sheets" ? !!picked && selectedGid != null : !!selectedFile

  return (
    <>
      {trigger(openDialog)}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        maxWidth="xl"
        description={description}
        header={
          csvOnly ? undefined : (
          <SegmentedToggle
            selectedIndex={source === "csv" ? 1 : 0}
            fullWidth
            className="mt-4 rounded-lg border border-border-secondary bg-background"
          >
            {(
              [
                ["sheets", "Google Sheets"],
                ["csv", "CSV"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setSource(value)
                  setError(null)
                }}
                className={segmentedOptionClass + " text-xs"}
              >
                {value === "sheets" ? (
                  <Image src="/google-sheets.png" alt="" width={16} height={16} className="shrink-0" />
                ) : (
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-4 w-4 shrink-0"
                    aria-hidden="true"
                  >
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                    <line x1="16" y1="13" x2="8" y2="13" />
                    <line x1="16" y1="17" x2="8" y2="17" />
                    <polyline points="10 9 9 9 8 9" />
                  </svg>
                )}
                {label}
              </button>
            ))}
          </SegmentedToggle>
          )
        }
        onSubmit={handleSubmit}
        footer={
          <ModalFooter>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="flex-1 rounded-lg border border-border-secondary px-4 py-2.5 text-sm font-medium hover:bg-fill-secondary"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="flex-1 rounded-lg border border-primary bg-primary-bg px-4 py-2.5 text-sm font-medium text-accent hover:bg-primary-bg-hover disabled:opacity-50"
            >
              Import
            </button>
          </ModalFooter>
        }
      >
        <div className="space-y-4">
          <div className="rounded-lg border border-border-secondary bg-fill-secondary px-4 py-3 text-sm">
            {hint}
          </div>
          {status?.(() => setOpen(false))}

          {source === "sheets" ? (
            !picked ? (
              <button
                type="button"
                onClick={() => void handleChooseSheet()}
                disabled={picking || !pickerReady}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-border-secondary px-4 py-3.5 text-sm font-medium transition-colors hover:bg-background-hover disabled:opacity-50"
              >
                <Image src="/google-sheets.png" alt="" width={18} height={18} className="shrink-0" />
                {picking ? "Opening Google Sheets…" : "Choose from Google Sheets"}
              </button>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between rounded-lg border border-border-secondary px-4 py-2.5 text-sm">
                  <span className="text-foreground-secondary">
                    Selected <span className="font-medium text-foreground">{picked.fileName}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleChooseSheet()}
                    disabled={picking || !pickerReady}
                    className="text-xs font-medium text-foreground-secondary hover:text-foreground disabled:opacity-50"
                  >
                    Change
                  </button>
                </div>
                {tabs === null ? (
                  <p className="text-sm text-foreground-secondary">Reading sheet…</p>
                ) : tabs.length > 1 ? (
                  <label className="flex items-center gap-3">
                    <span className="shrink-0 text-sm font-medium text-foreground-secondary">Tab</span>
                    <select
                      value={selectedGid ?? ""}
                      onChange={(e) => setSelectedGid(Number(e.target.value))}
                      className="min-w-0 flex-1 rounded-lg border border-border-secondary bg-background px-3 py-2 text-sm outline-none focus:border-border"
                    >
                      {tabs.map((tab) => (
                        <option key={tab.gid} value={tab.gid}>
                          {tab.title}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </div>
            )
          ) : (
            <div>
              <FileDropzone
                onFilesSelected={(files) => {
                  setSelectedFile(files[0] ?? null)
                  setError(null)
                }}
                accept=".csv,text/csv"
                className={fileDropzoneSurfaceClassName(Boolean(selectedFile))}
              >
                <FileDropzoneContent
                  fileName={selectedFile?.name}
                  emptyLabel="Click or drag and drop to upload a CSV file"
                  onRemove={() => setSelectedFile(null)}
                />
              </FileDropzone>
            </div>
          )}
        </div>

        {error && <p className="text-sm text-error">{error}</p>}
      </Modal>
    </>
  )
}
