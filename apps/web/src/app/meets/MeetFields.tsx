"use client"

import { SegmentedToggle, segmentedActiveClass, segmentedOptionClass } from "@/components/ui/SegmentedToggle"
import BannerCropper from "@/components/athlete/BannerCropper"
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react"
import { flushSync } from "react-dom"
import { useDontReloadWhileBusy } from "@/lib/use-dont-reload"
import { parseTypedDate, TimePicker, TimeZonePicker } from "@/components/ui/CustomDateTimePicker"
import { FileDropzone } from "@/components/ui/FileDropzone"
import { AppIcon } from "@/components/ui/AppIcon"
import ActionIcon from "@/components/ui/ActionIcon"
import HoverDetail from "@/components/ui/HoverDetail"
import { downloadBlob } from "@/components/ui/export-menu"
import {
  DEFAULT_INDIVIDUAL_POINTS,
  DEFAULT_INTRASQUAD_SETTINGS,
  DEFAULT_RELAY_POINTS,
  DEFAULT_TIME_ZONE,
  INTRASQUAD_LANE_CHOICES,
  type IntrasquadSettings,
  defaultSeason,
  doubledScoringValues,
  formatClockTime,
  formatScoringValues,
  formatSeasonLabel,
  scoringTextMatches,
  meetFileName,
  parseScoringValues,
  zonedDayKey,
  zoneAbbreviation,
} from "@swimbuzz/shared"
import DropdownPanel from "@/components/ui/DropdownPanel"
import { useEscapeToClose } from "@/lib/use-escape-to-close"

export type MeetFormState = {
  name: string
  location: string
  startDate: string
  startTime: string
  timeZone: string
  endDate: string
  course: string
  season: string
  school: string
  /** An intrasquad: its times are marked unofficial everywhere but its own pages. */
  unofficial: boolean
  /** An intrasquad's mixed individual events are placed and scored for women and men separately. */
  scoreByGender: boolean
  /**
   * The season's Nationals: its order of events numbers the Nationals page. One meet per season,
   * so the switch is disabled while another meet holds the form's season.
   */
  nationals: boolean
  /** An intrasquad's pool and timing setup and teams. Null for one that wasn't run in the app. */
  intrasquad?: IntrasquadSettings | null
  iconUrl: string
  bannerUrl: string
  packetUrl: string
  psychSheetUrl: string
  heatSheetUrl: string
  resultsUrl: string
  /**
   * Points by place, as written ("20, 17, 16"), for individual events and relays. Both the meet page
   * and the meets list load them, so the edit dialog is the same from either; a form that leaves
   * them out hides the fields and saving it keeps the meet's table.
   */
  scoringIndividual?: string
  scoringRelay?: string
}

export const emptyMeetForm: MeetFormState = {
  name: "",
  location: "",
  startDate: "",
  startTime: "",
  timeZone: DEFAULT_TIME_ZONE,
  endDate: "",
  course: "SCY",
  season: "",
  school: "",
  unofficial: false,
  scoreByGender: false,
  nationals: false,
  intrasquad: null,
  iconUrl: "",
  bannerUrl: "",
  packetUrl: "",
  psychSheetUrl: "",
  heatSheetUrl: "",
  resultsUrl: "",
  scoringIndividual: "",
  scoringRelay: "",
}

const inputClass =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none transition-[border-color,box-shadow]"
const labelClass = "mb-1 block text-xs font-medium text-foreground-secondary"

/**
 * Tab (not Shift+Tab) out of an empty field fills in its placeholder, so a suggested default like
 * the home pool is one keystroke; focus still moves on as usual.
 */
function tabFillsPlaceholder(value: string, placeholder: string, fill: (value: string) => void) {
  return (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Tab" && !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey && !value.trim()) fill(placeholder)
  }
}

const LOCATION_PLACEHOLDER = "McAuley Aquatic Center"
const SCHOOL_PLACEHOLDER = "Georgia Tech"

const COURSES = ["SCY", "SCM", "LCM"] as const
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"]
const ICON_ACCEPT = "image/png,image/jpeg,image/jpg,image/gif,image/webp,image/svg+xml"
const BANNER_ACCEPT = "image/png,image/jpeg,image/jpg,image/webp,image/svg+xml"
const IMAGE_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/svg+xml": "svg",
}

/**
 * `<a download>` is ignored for cross-origin URLs (Supabase Storage), so the image is
 * fetched as a blob — directly when the host allows CORS, else via the same-origin proxy.
 */
async function fetchImageBlob(url: string) {
  try {
    const res = await fetch(url)
    if (res.ok) return await res.blob()
  } catch {
    // Fall through to the proxy.
  }
  const res = await fetch("/api/remote-file", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  })
  if (!res.ok) throw new Error(`Download failed (${res.status})`)
  return res.blob()
}

function pad(value: number) {
  return String(value).padStart(2, "0")
}

function isoDate(year: number, month: number, day: number) {
  return `${year}-${pad(month + 1)}-${pad(day)}`
}

function parseIso(value: string) {
  const [y, m, d] = value.split("-").map(Number)
  return { y, m: m - 1, d }
}

/** "Oct 3–5, 2026 · 6:00 PM EDT" */
function whenLabel(form: MeetFormState): string {
  if (!form.startDate) return ""
  const a = parseIso(form.startDate)
  let label = `${MONTHS[a.m]} ${a.d}`
  if (form.endDate && form.endDate !== form.startDate) {
    const b = parseIso(form.endDate)
    label += b.m === a.m && b.y === a.y ? `–${b.d}, ${b.y}` : ` – ${MONTHS[b.m]} ${b.d}, ${b.y}`
  } else {
    label += `, ${a.y}`
  }
  if (form.startTime) {
    const zone = zoneAbbreviation(form.timeZone || DEFAULT_TIME_ZONE, new Date(a.y, a.m, a.d, 12))
    label += ` · ${formatClockTime(form.startTime)} ${zone}`
  }
  return label
}

const PANEL_GAP = 6
const PANEL_WIDTH = 300
const VIEWPORT_MARGIN = 12

function panelWidth() {
  return Math.min(PANEL_WIDTH, window.innerWidth - VIEWPORT_MARGIN * 2)
}

/** Vertical edge is `top` when placed below the field, `bottom` when placed above it. */
type PanelPosition = { above: boolean; top?: number; bottom?: number; left: number; width: number; maxHeight: number }

/**
 * Renders the date panel in a portal anchored under the "When" field, so it floats over
 * the modal instead of growing it. Nested pickers (e.g. the time picker) portal their own
 * popovers marked with `data-floating-popover`; clicks there don't count as outside clicks.
 */
function FloatingDateRangePanel({
  open,
  anchorRef,
  onClose,
  ...panelProps
}: {
  open: boolean
  anchorRef: RefObject<HTMLButtonElement | null>
  onClose: () => void
  form: MeetFormState
  setForm: React.Dispatch<React.SetStateAction<MeetFormState>>
}) {
  const panelRef = useRef<HTMLElement>(null)
  const [position, setPosition] = useState<PanelPosition | null>(null)
  // Blur first so a half-typed date field commits before the panel unmounts.
  const close = useCallback(() => {
    const active = document.activeElement
    if (active instanceof HTMLElement && panelRef.current?.contains(active)) active.blur()
    onClose()
  }, [onClose])
  useEscapeToClose(open, close)

  const reposition = useCallback(() => {
    const anchor = anchorRef.current
    if (!anchor) return
    const rect = anchor.getBoundingClientRect()
    const height = panelRef.current?.scrollHeight ?? 0
    const roomBelow = window.innerHeight - rect.bottom - PANEL_GAP - VIEWPORT_MARGIN
    const roomAbove = rect.top - PANEL_GAP - VIEWPORT_MARGIN
    const placeBelow = roomBelow >= height || roomBelow >= roomAbove
    const maxHeight = Math.max(160, placeBelow ? roomBelow : roomAbove)
    const width = panelWidth()
    const left = Math.max(VIEWPORT_MARGIN, Math.min(rect.left, window.innerWidth - width - VIEWPORT_MARGIN))
    // Pin the edge nearest the field so the panel hugs it regardless of its own height.
    const vertical = placeBelow
      ? { top: rect.bottom + PANEL_GAP }
      : { bottom: window.innerHeight - rect.top + PANEL_GAP }
    setPosition({ ...vertical, above: !placeBelow, left, width, maxHeight })
  }, [anchorRef])

  useLayoutEffect(() => {
    if (open) reposition()
  }, [open, reposition])

  // Once placed (it's measured hidden first, and hidden fields can't take focus), put the cursor
  // in the start date with its text selected, so typing replaces it straight away.
  const placed = position !== null
  useEffect(() => {
    if (!open || !placed) return
    const start = panelRef.current?.querySelector<HTMLInputElement>('input[aria-label="Start Date"]')
    start?.focus({ preventScroll: true })
    start?.select()
  }, [open, placed])

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: MouseEvent) {
      const target = event.target as Element
      if (anchorRef.current?.contains(target) || panelRef.current?.contains(target)) return
      if (target.closest?.("[data-floating-popover]")) return
      close()
    }
    document.addEventListener("mousedown", onPointerDown)
    window.addEventListener("resize", reposition)
    window.addEventListener("scroll", reposition, true)
    return () => {
      document.removeEventListener("mousedown", onPointerDown)
      window.removeEventListener("resize", reposition)
      window.removeEventListener("scroll", reposition, true)
    }
  }, [open, anchorRef, close, reposition])

  return (
    <DropdownPanel
      open={open}
      portal
      placement="manual"
      origin={position?.above ? "bottom-left" : "top-left"}
      panelRef={panelRef}
      role="dialog"
      aria-label="Meet dates"
      className="fixed z-[60] overflow-y-auto rounded-xl shadow-2xl shadow-black/10 dark:shadow-black/30"
      style={
        position
          ? {
              top: position.top,
              bottom: position.bottom,
              left: position.left,
              width: position.width,
              maxHeight: position.maxHeight,
            }
          : // Measured off-screen at its final width before the first placement.
            { top: 0, left: 0, width: panelWidth(), visibility: "hidden" }
      }
    >
      <MeetDateRangePanel {...panelProps} />
    </DropdownPanel>
  )
}

/** "Oct 3, 2026" */
function shortDate(value: string) {
  if (!value) return ""
  const { y, m, d } = parseIso(value)
  return `${MONTHS[m]} ${d}, ${y}`
}

/**
 * Free-text date field inside the range panel. Accepts the same formats as the app's
 * DatePicker ("10/3/2026", "Oct 3", "next friday"…), commits on blur or Enter, and
 * flags input the caller rejects.
 */
function TypedDateInput({
  label,
  value,
  placeholder,
  disabled = false,
  onCommit,
  onPreview,
}: {
  label: string
  value: string
  placeholder: string
  disabled?: boolean
  /** Returns false to reject the date. "" clears it. */
  onCommit: (value: string) => boolean
  /** Called while typing once the text parses, to page the calendar to it. */
  onPreview: (value: string) => void
}) {
  const [text, setText] = useState(() => shortDate(value))
  const [invalid, setInvalid] = useState(false)
  const [shownValue, setShownValue] = useState(value)
  if (value !== shownValue) {
    setShownValue(value)
    setText(shortDate(value))
    setInvalid(false)
  }

  function toIso(raw: string) {
    const parsed = parseTypedDate(raw)
    return parsed ? isoDate(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()) : null
  }

  function commit() {
    const raw = text.trim()
    const next = raw ? toIso(raw) : ""
    if (next === null || !onCommit(next)) {
      setInvalid(true)
      return
    }
    setText(shortDate(next))
    setInvalid(false)
  }

  return (
    <div className="min-w-0">
      <label className={labelClass}>{label}</label>
      <input
        aria-label={label}
        aria-invalid={invalid || undefined}
        value={text}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => {
          setText(e.target.value)
          setInvalid(false)
          const next = toIso(e.target.value)
          if (next) onPreview(next)
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault()
            e.currentTarget.blur()
          }
        }}
        className={`${inputClass} tabular-nums disabled:cursor-not-allowed disabled:opacity-50 ${
          invalid ? "!border-error focus:!ring-error/25" : ""
        }`}
      />
    </div>
  )
}

function MeetDateRangePanel({
  form,
  setForm,
}: {
  form: MeetFormState
  setForm: React.Dispatch<React.SetStateAction<MeetFormState>>
}) {
  const [view, setView] = useState<[number, number]>(() => {
    if (form.startDate) {
      const { y, m } = parseIso(form.startDate)
      return [y, m]
    }
    const now = new Date()
    return [now.getFullYear(), now.getMonth()]
  })
  const [year, month] = view
  const leading = new Date(year, month, 1).getDay()
  // Always six weeks, so the panel keeps one height while paging through months.
  const days = Array.from({ length: 42 }, (_, i) => new Date(year, month, 1 - leading + i))
  const title = new Date(year, month, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" })

  function showMonthOf(value: string) {
    const { y, m } = parseIso(value)
    setView([y, m])
  }

  // First click sets the start; a later click sets the end. Clicking again after a full
  // range (or on/before the start) starts over as a single day.
  function pick(value: string) {
    setForm((f) => {
      if (!f.startDate || f.endDate || value <= f.startDate) return { ...f, startDate: value, endDate: "" }
      return { ...f, endDate: value }
    })
  }

  function commitStart(value: string) {
    setForm((f) => ({ ...f, startDate: value, endDate: value && f.endDate > value ? f.endDate : "" }))
    if (value) showMonthOf(value)
    return true
  }

  function commitEnd(value: string) {
    if (value && value < form.startDate) return false
    setForm((f) => ({ ...f, endDate: value === f.startDate ? "" : value }))
    if (value) showMonthOf(value)
    return true
  }

  const navClass =
    "flex h-7 w-7 items-center justify-center rounded-lg text-foreground-secondary transition-colors hover:bg-fill"

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-background-layout p-3.5">
      <div className="grid grid-cols-2 gap-3">
        <TypedDateInput
          label="Start Date"
          value={form.startDate}
          placeholder="MM/DD/YYYY"
          onCommit={commitStart}
          onPreview={showMonthOf}
        />
        <TypedDateInput
          label="End Date"
          value={form.endDate}
          placeholder={form.startDate ? "Same day" : "MM/DD/YYYY"}
          disabled={!form.startDate}
          onCommit={commitEnd}
          onPreview={showMonthOf}
        />
      </div>
      <div className="flex items-center justify-between">
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => setView(month === 0 ? [year - 1, 11] : [year, month - 1])}
          className={navClass}
        >
          <AppIcon name="chevronLeft" className="h-4 w-4" />
        </button>
        <span className="text-sm font-semibold text-foreground">{title}</span>
        <button
          type="button"
          aria-label="Next month"
          onClick={() => setView(month === 11 ? [year + 1, 0] : [year, month + 1])}
          className={navClass}
        >
          <AppIcon name="chevronRight" className="h-4 w-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center text-xs tabular-nums">
        {WEEKDAYS.map((day, i) => (
          <span key={i} className="py-0.5 text-foreground-tertiary">
            {day}
          </span>
        ))}
        {days.map((day) => {
          const value = isoDate(day.getFullYear(), day.getMonth(), day.getDate())
          const isEnd = value === form.startDate || value === form.endDate
          const inRange =
            Boolean(form.startDate && form.endDate) && value > form.startDate && value < form.endDate
          const outsideMonth = day.getMonth() !== month
          return (
            <button
              type="button"
              key={value}
              onClick={() => pick(value)}
              aria-pressed={isEnd}
              aria-label={day.toLocaleDateString(undefined, {
                weekday: "long",
                month: "long",
                day: "numeric",
                year: "numeric",
              })}
              className={`aspect-square rounded-md text-xs transition-colors ${
                isEnd
                  ? `${segmentedActiveClass} font-semibold`
                  : inRange
                    ? "bg-primary/10 text-foreground"
                    : outsideMonth
                      ? "text-foreground-quaternary hover:bg-fill"
                      : "text-foreground hover:bg-fill"
              }`}
            >
              {day.getDate()}
            </button>
          )
        })}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelClass}>First Session</label>
          <TimePicker
            value={form.startTime}
            onChange={(value) => setForm((f) => ({ ...f, startTime: value }))}
            ariaLabel="First session time"
            placeholder="Add time"
          />
        </div>
        <div>
          <label className={labelClass}>Time Zone</label>
          <TimeZonePicker
            value={form.timeZone}
            onChange={(value) => setForm((f) => ({ ...f, timeZone: value }))}
            ariaLabel="Meet time zone"
            date={form.startDate}
            compact
          />
        </div>
      </div>
    </div>
  )
}

/** Banner + overlapping icon tile at the top of the create/edit meet dialog. */
export function MeetImageHeader({
  title,
  form,
  setForm,
  onUploaded,
  onError,
  onUploadingChange,
  canShrink = false,
}: {
  title: string
  form: MeetFormState
  setForm: React.Dispatch<React.SetStateAction<MeetFormState>>
  onUploaded?: (url: string) => void
  onError: (message: string | null) => void
  onUploadingChange?: (uploading: boolean) => void
  /** Let the banner get shorter when the fields under it would otherwise scroll. */
  canShrink?: boolean
}) {
  const [iconUploading, setIconUploading] = useState(false)
  const [bannerUploading, setBannerUploading] = useState(false)
  const [bannerCroppingSrc, setBannerCroppingSrc] = useState<string | null>(null)
  const [downloading, setDownloading] = useState<"icon" | "banner" | null>(null)
  const uploading = iconUploading || bannerUploading

  async function downloadImage(kind: "icon" | "banner", url: string) {
    setDownloading(kind)
    onError(null)
    try {
      const blob = await fetchImageBlob(url)
      const ext = IMAGE_EXT[blob.type] ?? (kind === "banner" ? "jpg" : "png")
      downloadBlob(blob, meetFileName(kind === "icon" ? "Icon" : "Banner", form.name, ext))
    } catch {
      onError(`Could not download the ${kind}`)
    } finally {
      setDownloading(null)
    }
  }

  useDontReloadWhileBusy(uploading)

  useEffect(() => {
    onUploadingChange?.(uploading)
  }, [uploading, onUploadingChange])

  async function uploadImage(endpoint: string, file: Blob, name?: string) {
    const formData = new FormData()
    if (name) formData.append("file", file, name)
    else formData.append("file", file)
    // Vercel rejects request bodies over ~4.5MB with a non-JSON page.
    if (file.size > 4 * 1024 * 1024) throw new Error("Image must be 4 MB or smaller")
    const res = await fetch(endpoint, { method: "POST", body: formData })
    const data = await res.json().catch(() => null)
    if (!res.ok || !data?.url) {
      throw new Error(data?.error ?? `Upload failed (${res.status})`)
    }
    return data.url as string
  }

  async function handleIconFiles(files: File[]) {
    const file = files[0]
    if (!file) return
    setIconUploading(true)
    onError(null)
    try {
      const url = await uploadImage("/api/meets/icon", file)
      setForm((f) => ({ ...f, iconUrl: url }))
      onUploaded?.(url)
    } catch (err) {
      onError(err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setIconUploading(false)
    }
  }

  function handleBannerFiles(files: File[]) {
    const file = files[0]
    if (!file) return
    onError(null)
    setBannerCroppingSrc(URL.createObjectURL(file))
  }

  function closeCropper() {
    if (bannerCroppingSrc) URL.revokeObjectURL(bannerCroppingSrc)
    setBannerCroppingSrc(null)
  }

  async function onBannerCropped(blob: Blob) {
    setBannerUploading(true)
    onError(null)
    try {
      const url = await uploadImage("/api/meets/banner", blob, "banner.jpg")
      setForm((f) => ({ ...f, bannerUrl: url }))
      onUploaded?.(url)
    } catch (err) {
      onError(err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setBannerUploading(false)
      closeCropper()
    }
  }

  return (
    <div
      className={`relative aspect-[2/1] w-full border-b border-border ${canShrink ? "min-h-20 shrink-[9999]" : "shrink-0"}`}
    >
      {/* 2:1 like BannerCropper, so the preview shows the whole uploaded banner. */}
      <h2 className="sr-only">{title}</h2>
      <FileDropzone
        onFilesSelected={handleBannerFiles}
        accept={BANNER_ACCEPT}
        disabled={bannerUploading}
        className={`group !absolute inset-0 overflow-hidden rounded-t-2xl bg-background ${
          form.bannerUrl ? "" : "border border-dashed border-foreground-quaternary"
        }`}
      >
        {form.bannerUrl ? (
          <>
            <img src={form.bannerUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
            <div
              className={`absolute inset-0 flex items-center justify-center gap-2 bg-black/45 transition-opacity ${
                bannerUploading ? "opacity-100" : "opacity-0 group-hover:opacity-100"
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="flex h-8 items-center rounded-lg border border-primary bg-primary-bg px-3.5 text-[13px] font-medium text-accent transition-colors hover:bg-primary-bg-hover">
                  {bannerUploading ? "Uploading…" : "Click or drop to replace"}
                </span>
                {!bannerUploading ? (
                  <>
                    <button
                      type="button"
                      aria-label="Download banner"
                      disabled={downloading === "banner"}
                      onClick={(e) => {
                        e.stopPropagation()
                        void downloadImage("banner", form.bannerUrl)
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background text-foreground transition-colors hover:bg-fill disabled:opacity-60"
                    >
                      <AppIcon name="download" className="h-4 w-4" />
                      <HoverDetail label="Download banner" />
                    </button>
                    <button
                      type="button"
                      aria-label="Remove banner"
                      onClick={(e) => {
                        e.stopPropagation()
                        setForm((f) => ({ ...f, bannerUrl: "" }))
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-error-border bg-background text-error transition-colors hover:bg-error-bg"
                    >
                      <ActionIcon kind="delete" className="h-4 w-4" />
                      <HoverDetail label="Remove banner" />
                    </button>
                  </>
                ) : null}
              </div>
            </div>
          </>
        ) : (
          <div className="flex h-full w-full items-center justify-center p-3.5 text-center text-xs text-foreground">
            {bannerUploading ? "Uploading…" : "Click or drag and drop to upload a banner"}
          </div>
        )}
      </FileDropzone>

      <div className="absolute -bottom-[30px] left-6 z-[2] h-[68px] w-[68px] overflow-hidden rounded-xl border-[3px] border-background bg-fill">
        <FileDropzone
          onFilesSelected={(files) => void handleIconFiles(files)}
          accept={ICON_ACCEPT}
          disabled={iconUploading}
          className="group !absolute inset-0"
        >
          {form.iconUrl ? (
            <img src={form.iconUrl} alt="Meet icon" className="absolute inset-0 h-full w-full object-contain" />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center rounded-[9px] border border-dashed border-foreground-quaternary bg-background text-xs font-medium text-accent transition-colors group-hover:border-primary/60">
              {iconUploading ? "…" : "+ Icon"}
            </div>
          )}
        </FileDropzone>
        {form.iconUrl ? (
          <button
            type="button"
            aria-label="Remove icon"
            onClick={() => setForm((f) => ({ ...f, iconUrl: "" }))}
            className="absolute right-0.5 top-0.5 z-[1] flex h-[18px] w-[18px] items-center justify-center rounded-full border border-border bg-background text-foreground transition-colors hover:bg-fill"
          >
            <AppIcon name="x" className="h-2.5 w-2.5" strokeWidth={2.5} />
            <HoverDetail label="Remove icon" />
          </button>
        ) : null}
        {form.iconUrl ? (
          <button
            type="button"
            aria-label="Download icon"
            disabled={downloading === "icon"}
            onClick={() => void downloadImage("icon", form.iconUrl)}
            className="absolute bottom-0.5 right-0.5 z-[1] flex h-[18px] w-[18px] items-center justify-center rounded-full border border-border bg-background text-foreground transition-colors hover:bg-fill disabled:opacity-60"
          >
            <AppIcon name="download" className="h-2.5 w-2.5" strokeWidth={2.5} />
            <HoverDetail label="Download icon" />
          </button>
        ) : null}
      </div>

      <BannerCropper
        imageSrc={bannerCroppingSrc}
        isOpen={bannerCroppingSrc !== null}
        onClose={closeCropper}
        onSave={onBannerCropped}
      />
    </div>
  )
}

/** The meet dialog's two sides: the meet's details, and the settings a meet rarely needs. */
export type MeetFormView = "info" | "settings"

export function MeetViewToggle({ view, onChange }: { view: MeetFormView; onChange: (view: MeetFormView) => void }) {
  return (
    <div role="radiogroup" aria-label="Meet info or settings" className="flex justify-end">
      <SegmentedToggle
        selectedIndex={view === "info" ? 0 : 1}
        className="rounded-lg border border-border bg-background"
      >
        {(
          [
            ["info", "Info"],
            ["settings", "Settings"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={view === value}
            onClick={() => onChange(value)}
            className={`${segmentedOptionClass} !py-1.5 !text-xs`}
          >
            {label}
          </button>
        ))}
      </SegmentedToggle>
    </div>
  )
}

export default function MeetFields({
  view,
  onViewChange,
  form,
  setForm,
  initialSeasons,
  meetId,
}: {
  view: MeetFormView
  onViewChange: (view: MeetFormView) => void
  form: MeetFormState
  setForm: React.Dispatch<React.SetStateAction<MeetFormState>>
  initialSeasons?: string[]
  /** The meet being edited (none when creating), so its own Nationals link doesn't disable the switch. */
  meetId?: string
}) {
  const [calendarOpen, setCalendarOpen] = useState(false)
  const whenButtonRef = useRef<HTMLButtonElement>(null)
  const closeCalendar = useCallback(() => setCalendarOpen(false), [])
  const [fetchedSeasons, setFetchedSeasons] = useState<string[]>(initialSeasons ?? [])

  useEffect(() => {
    if (!initialSeasons) {
      fetch("/api/seasons")
        .then((res) => {
          if (!res.ok) return []
          return res.json().catch(() => [])
        })
        .then((data) => {
          setFetchedSeasons(Array.isArray(data) ? data : [])
        })
        .catch(() => setFetchedSeasons([]))
    }
  }, [initialSeasons])

  useEffect(() => {
    if (fetchedSeasons.length > 0 && !form.season) {
      setForm((f) => ({ ...f, season: defaultSeason(fetchedSeasons) ?? "" }))
    }
  }, [fetchedSeasons, form.season, setForm])

  const options = Array.from(new Set([...fetchedSeasons]))
  const nationalsHolder = useSeasonNationalsHolder(form.season)
  const nationalsTaken = nationalsHolder != null && nationalsHolder.id !== meetId

  const set = <K extends keyof MeetFormState>(key: K, value: MeetFormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }))

  const intrasquad = form.unofficial ? form.intrasquad : null
  const updateIntrasquad = (change: Partial<IntrasquadSettings>) =>
    setForm((prev) => (prev.intrasquad ? { ...prev, intrasquad: { ...prev.intrasquad, ...change } } : prev))

  const when = whenLabel(form)

  return (
    // Both sides share one grid cell and the info always holds its space, so the dialog doesn't
    // shrink on switching to the shorter settings.
    <div className="grid [&>*]:col-start-1 [&>*]:row-start-1">
      <div className={`flex min-w-0 flex-col gap-3.5 ${view === "info" ? "" : "invisible"}`}>
        <div>
          <label className={labelClass}>
            Meet Name <span className="text-error">*</span>
          </label>
          <input
            required
            value={form.name}
            onChange={(e) => set("name", e.target.value)}
            placeholder="Sting 'Em Classic"
            className={`${inputClass} !text-base font-semibold`}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <label className={labelClass}>Location</label>
            <input
              value={form.location}
              onChange={(e) => set("location", e.target.value)}
              onKeyDown={tabFillsPlaceholder(form.location, LOCATION_PLACEHOLDER, (v) => set("location", v))}
              placeholder={LOCATION_PLACEHOLDER}
              className={inputClass}
            />
          </div>
          <div className="min-w-0">
            <label className={labelClass}>School</label>
            <input
              value={form.school}
              onChange={(e) => set("school", e.target.value)}
              onKeyDown={tabFillsPlaceholder(form.school, SCHOOL_PLACEHOLDER, (v) => set("school", v))}
              placeholder={SCHOOL_PLACEHOLDER}
              className={inputClass}
            />
          </div>
        </div>

        <div>
          <label className={labelClass}>
            When <span className="text-error">*</span>
          </label>
          <button
            ref={whenButtonRef}
            type="button"
            onClick={() => setCalendarOpen((o) => !o)}
            aria-expanded={calendarOpen}
            className={`flex w-full items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2 text-left text-sm outline-none transition-[border-color,box-shadow] focus-visible:border-primary focus-visible:ring-[3px] focus-visible:ring-primary/35 ${
              calendarOpen ? "border-primary ring-[3px] ring-primary/35" : "border-border"
            }`}
          >
            <span className={`truncate tabular-nums ${when ? "text-foreground" : "text-foreground-tertiary"}`}>
              {when || "Choose dates"}
            </span>
            <AppIcon
              name="chevronDown"
              className={`h-4 w-4 shrink-0 text-foreground-tertiary transition-transform duration-200 ${
                calendarOpen ? "rotate-180" : ""
              }`}
            />
          </button>
          <FloatingDateRangePanel
            open={calendarOpen}
            anchorRef={whenButtonRef}
            form={form}
            setForm={setForm}
            onClose={closeCalendar}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <label className={labelClass}>
              Course <span className="text-error">*</span>
            </label>
            <SelectInput
              ariaLabel="Course"
              options={COURSES.map((course) => ({ value: course, label: course }))}
              value={form.course}
              onChange={(course) => set("course", course)}
            />
          </div>
          <div className="min-w-0">
            <label className={labelClass}>
              Season <span className="text-error">*</span>
            </label>
            <SelectInput
              ariaLabel="Season"
              options={options.map((season) => ({ value: season, label: formatSeasonLabel(season) }))}
              value={form.season}
              onChange={(season) => set("season", season)}
            />
          </div>
        </div>
      </div>

      <div
        className={`min-w-0 flex-col gap-4 pt-2 ${view === "settings" ? "flex" : "hidden"}`}
        // Saving from the info with a team name missing: show the field, so the browser can point at it.
        onInvalidCapture={() => flushSync(() => onViewChange("settings"))}
      >
        <MeetSwitch
          label="Intrasquad"
          info="Take sign-ups and run the meet here. Times are unofficial (*), and only 25s count toward records."
          on={form.unofficial}
          onChange={(on) =>
            setForm((prev) => ({
              ...prev,
              unofficial: on,
              // Over already: there's nothing to set up.
              intrasquad: on && !isMeetOver(form) ? DEFAULT_INTRASQUAD_SETTINGS : null,
              nationals: on ? false : prev.nationals,
              scoreByGender: on && prev.scoreByGender,
            }))
          }
        />
        {form.unofficial ? null : (
          <MeetSwitch
            label="Nationals Meet"
            info={
              nationalsTaken && !form.nationals
                ? `${nationalsHolder.name} is already this season's Nationals meet.`
                : "Its order of events numbers the events on the Nationals page. One meet per season."
            }
            disabled={nationalsTaken && !form.nationals}
            on={form.nationals}
            onChange={(on) => set("nationals", on)}
          />
        )}
        {intrasquad ? <TeamAndLaneFields settings={intrasquad} update={updateIntrasquad} /> : null}
        <TimingAndPointsFields form={form} setForm={setForm} settings={intrasquad} update={updateIntrasquad} />
        {intrasquad ? (
          <MeetSwitch
            label="Take Splits"
            on={intrasquad.splits}
            onChange={(splits) => updateIntrasquad({ splits })}
          />
        ) : null}
        {form.unofficial ? (
          <MeetSwitch
            label="Score Mixed Events Separately by Gender"
            on={form.scoreByGender}
            onChange={(on) => set("scoreByGender", on)}
          />
        ) : null}
      </div>
    </div>
  )
}

function isMeetOver({ startDate, endDate, timeZone }: MeetFormState): boolean {
  const last = endDate || startDate
  return Boolean(last) && last < zonedDayKey(new Date(), timeZone)
}

const TIMING_CHOICES = [
  { value: "phones", label: "Timers' Phones" },
  { value: "sheets", label: "Printed Sheets" },
] as const

/** A dropdown that looks like the form's text fields. */
function SelectInput<T extends string>({
  ariaLabel,
  options,
  value,
  onChange,
}: {
  ariaLabel: string
  options: readonly { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div className="relative">
      <select
        required
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className={`${inputClass} appearance-none pr-9`}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <AppIcon
        name="chevronDown"
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground-tertiary"
      />
    </div>
  )
}

/** An intrasquad's two teams, and the lanes they swim in. */
function TeamAndLaneFields({
  settings,
  update,
}: {
  settings: IntrasquadSettings
  update: (change: Partial<IntrasquadSettings>) => void
}) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        {(["teamOne", "teamTwo"] as const).map((key, i) => {
          const label = i === 0 ? "Team 1 (Odd Lanes)" : "Team 2 (Even Lanes)"
          return (
            <div key={key} className="min-w-0">
              <label className={labelClass}>
                {label} <span className="text-error">*</span>
              </label>
              <input
                aria-label={label}
                required
                maxLength={24}
                value={settings[key]}
                onChange={(e) => update({ [key]: e.target.value })}
                className={inputClass}
              />
            </div>
          )
        })}
      </div>
      <div>
        <span className={labelClass}>Lanes</span>
        <div
          role="group"
          aria-label="Lanes"
          className="grid grid-cols-11 divide-x divide-border overflow-hidden rounded-lg border border-border"
        >
          {INTRASQUAD_LANE_CHOICES.map((lane) => {
            const on = settings.lanes.includes(lane)
            return (
              <button
                key={lane}
                type="button"
                aria-pressed={on}
                aria-label={`Lane ${lane}`}
                // Two teams need a lane each.
                disabled={on && settings.lanes.length <= 2}
                onClick={() =>
                  update({
                    lanes: on
                      ? settings.lanes.filter((l) => l !== lane)
                      : [...settings.lanes, lane].sort((a, b) => a - b),
                  })
                }
                className={`h-7 text-[13px] font-medium tabular-nums transition-colors ${
                  on ? "bg-primary-bg text-accent" : "text-foreground-tertiary hover:bg-background-hover"
                }`}
              >
                {lane}
              </button>
            )
          })}
        </div>
      </div>
    </>
  )
}

/** The meet (if any) that is `season`'s Nationals, for the form's Nationals switch. */
function useSeasonNationalsHolder(season: string) {
  const [holder, setHolder] = useState<{ season: string; meet: { id: string; name: string } | null } | null>(null)
  useEffect(() => {
    if (!season) return
    let cancelled = false
    fetch(`/api/qualifiers/nationals-meet?season=${encodeURIComponent(season)}`)
      .then((res) => (res.ok ? res.json() : { meet: null }))
      .then((data: { meet?: { id: string; name: string } | null }) => {
        if (!cancelled) setHolder({ season, meet: data.meet ?? null })
      })
      .catch(() => {
        if (!cancelled) setHolder({ season, meet: null })
      })
    return () => {
      cancelled = true
    }
  }, [season])
  // Only the answer for the season showing counts — a switched season waits for its own.
  return holder?.season === season ? holder.meet : null
}

/** An info icon beside a label that explains it on hover (or keyboard focus). */
function InfoTip({ text, className = "h-3.5 w-3.5" }: { text: string; className?: string }) {
  return (
    <span
      tabIndex={0}
      aria-label={text}
      className="inline-flex rounded-full text-foreground-tertiary outline-none transition-colors hover:text-primary focus-visible:text-primary"
    >
      <AppIcon name="info" className={className} />
      <HoverDetail label={text} textClassName="text-foreground max-w-64" />
    </span>
  )
}

/** A labeled on/off switch for a meet setting, with an optional info icon explaining it on hover. */
function MeetSwitch({
  label,
  info,
  on,
  onChange,
  disabled = false,
}: {
  label: string
  /** Explanation shown when hovering (or focusing) the info icon beside the label. */
  info?: string
  on: boolean
  onChange: (on: boolean) => void
  disabled?: boolean
}) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3">
      <p className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-foreground">
        {label}
        {info ? <InfoTip text={info} /> : null}
      </p>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!on)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
          on ? "bg-primary" : "bg-fill-secondary"
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full shadow transition-transform ${
            on ? "bg-background translate-x-5" : "bg-primary translate-x-0"
          }`}
        />
      </button>
    </div>
  )
}

type PointsChoice = "none" | "standard" | "custom"

const POINTS_CHOICES = [
  { value: "none", label: "None" },
  { value: "standard", label: "Standard" },
  { value: "custom", label: "Custom" },
] as const

/**
 * How an intrasquad is timed, and the meet's points by place. The points score finals and timed finals the results give no points for.
 * Nearly every meet uses the standard ones, with relays double, so the points themselves only show
 * for a meet with its own.
 */
function TimingAndPointsFields({
  form,
  setForm,
  settings,
  update,
}: {
  form: MeetFormState
  setForm: React.Dispatch<React.SetStateAction<MeetFormState>>
  /** Set for an intrasquad, which is timed here. */
  settings: IntrasquadSettings | null | undefined
  update: (change: Partial<IntrasquadSettings>) => void
}) {
  const individualText = form.scoringIndividual ?? ""
  const relayText = form.scoringRelay ?? ""
  /** Custom was picked, though the points may still be the standard ones (or none). */
  const [custom, setCustom] = useState(false)
  const choice: PointsChoice = custom
    ? "custom"
    : !individualText.trim() && !relayText.trim()
      ? "none"
      : scoringTextMatches(individualText, DEFAULT_INDIVIDUAL_POINTS) && scoringTextMatches(relayText, DEFAULT_RELAY_POINTS)
        ? "standard"
        : "custom"
  const setPoints = (individual: string, relay: string) =>
    setForm((prev) => ({ ...prev, scoringIndividual: individual, scoringRelay: relay }))
  const pick = (next: PointsChoice) => {
    setCustom(next === "custom")
    if (next === "none") setPoints("", "")
    if (next === "standard") setPoints(standardPoints, formatScoringValues(DEFAULT_RELAY_POINTS))
  }

  const standardPoints = formatScoringValues(DEFAULT_INDIVIDUAL_POINTS)
  const individual = parseScoringValues(individualText)
  // Relays start from double the individual points, once there are some.
  const relayPoints = formatScoringValues(individual?.length ? doubledScoringValues(individual) : DEFAULT_RELAY_POINTS)
  const hasPoints = form.scoringIndividual != null
  if (!settings && !hasPoints) return null
  return (
    <>
      <div className={`grid gap-3 ${settings && hasPoints ? "grid-cols-2" : ""}`}>
        {settings ? (
          <div className="min-w-0">
            <span className={labelClass}>Timing</span>
            <SelectInput
              ariaLabel="Timing"
              options={TIMING_CHOICES}
              value={settings.phoneTiming ? "phones" : "sheets"}
              onChange={(timing) => update({ phoneTiming: timing === "phones" })}
            />
          </div>
        ) : null}
        {hasPoints ? (
          <div className="min-w-0">
            <span className={`${labelClass} !flex items-center gap-1`}>
              Points
              <InfoTip
                text={`Scores finals and timed finals by place when the results don't list points. Standard is ${standardPoints}, doubled for relays.`}
              />
            </span>
            <SelectInput ariaLabel="Points by Place" options={POINTS_CHOICES} value={choice} onChange={pick} />
          </div>
        ) : null}
      </div>
      {hasPoints && choice === "custom" ? (
        <>
          <div>
            <label className={labelClass}>Individual Points by Place</label>
            <input
              aria-label="Individual Points by Place"
              value={individualText}
              onChange={(e) => {
                setCustom(true)
                setPoints(e.target.value, relayText)
              }}
              onKeyDown={tabFillsPlaceholder(individualText, standardPoints, (v) => setPoints(v, relayText))}
              placeholder={standardPoints}
              inputMode="decimal"
              className={`${inputClass} tabular-nums`}
            />
          </div>
          <div>
            <label className={labelClass}>Relay Points by Place</label>
            <input
              aria-label="Relay Points by Place"
              value={relayText}
              onChange={(e) => {
                setCustom(true)
                setPoints(individualText, e.target.value)
              }}
              onKeyDown={tabFillsPlaceholder(relayText, relayPoints, (v) => setPoints(individualText, v))}
              placeholder={relayPoints}
              inputMode="decimal"
              className={`${inputClass} tabular-nums`}
            />
          </div>
        </>
      ) : null}
    </>
  )
}
