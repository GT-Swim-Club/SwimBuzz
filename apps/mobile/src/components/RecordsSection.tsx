import { useEffect, useMemo, useRef, useState } from "react"
import { Alert, Platform, Pressable, StyleSheet, Text, View } from "react-native"
import { useQuery } from "@tanstack/react-query"
import * as Sharing from "expo-sharing"
import { File, Paths } from "expo-file-system"
import {
  formatRecordTime,
  MANUAL_RECORD_LABEL,
  MANUAL_RECORD_MARK,
  recordHistoryExportFilename,
  recordsAsOfLabel,
  recordsExportFilename,
  recordSwimmerLabel,
  topTimesExportFilename,
  type RecordGender,
  type RecordGroup,
  type TeamRecordRow,
  type TopTimesMode,
} from "@swimbuzz/shared"
import { ActionSheet, EmptyState, ErrorBlock, LoadingBlock, usePalette, type ActionSheetItem } from "@swimbuzz/ui"
import { radii, spacing, type ColorPalette } from "@swimbuzz/tokens"
import { api, API_URL, getAccessToken } from "../lib/api"
import { saveCaptureToPhotos } from "../lib/roster-summary-share"
import { Icon } from "./Icon"
import { SegmentedOption, SegmentedToggle } from "./SegmentedToggle"
import { RecordsExportCapture } from "./RecordsExportCapture"
import { recordsErrorMessage, recordTitle, type RecordTarget } from "./RecordSheets"
import { RecordHistoryBoard, recordHistoryCardKey } from "./RecordHistoryBoard"
import { RecordTopTimesBoard } from "./RecordTopTimesBoard"

const GENDERS = [
  { value: "F", label: "Women" },
  { value: "M", label: "Men" },
] as const

type SectionView = "records" | "top" | "history"

const VIEWS: Array<{ value: SectionView; label: string }> = [
  { value: "records", label: "Records" },
  { value: "top", label: "Top 10" },
  { value: "history", label: "History" },
]

/** How long a card jumped to from the records list stays outlined. */
const HIGHLIGHT_MS = 1600

/** What a PDF export covers: the records sheet, a gender's top 10 in a mode, or a gender's record history. */
type PdfExport = { kind: "records" } | { kind: "top"; gender: "F" | "M"; mode: TopTimesMode } | { kind: "history"; gender: "F" | "M" }

const MODES: Array<{ value: TopTimesMode; label: string }> = [
  { value: "performers", label: "Performers" },
  { value: "performances", label: "Performances" },
]

/**
 * A PDF laid out by the API (like the web's Download PDF), ready for the share sheet: the records
 * sheet, a gender's top 10 in a mode, or a gender's record history.
 */
async function recordsPdfFile(pdf: PdfExport): Promise<File> {
  const token = await getAccessToken()
  const [path, filename] =
    pdf.kind === "top"
      ? [
          `/api/records/top/pdf?${new URLSearchParams({ gender: pdf.gender, mode: pdf.mode })}`,
          topTimesExportFilename(pdf.gender, pdf.mode),
        ]
      : pdf.kind === "history"
        ? [`/api/records/history/pdf?${new URLSearchParams({ gender: pdf.gender })}`, recordHistoryExportFilename(pdf.gender)]
        : ["/api/records/pdf", recordsExportFilename("pdf")]
  const res = await fetch(`${API_URL}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  })
  if (!res.ok) throw new Error("Could not create PDF")
  const bytes = new Uint8Array(await res.arrayBuffer())
  const file = new File(Paths.cache, filename)
  if (file.exists) file.delete()
  file.write(bytes)
  return file
}

/**
 * Team records (SCY) in the Nationals tab: one gender at a time, an event per row, grouped by stroke.
 * Read-only: records come from imported meet results and the records sheet. Tapping a record jumps to
 * its card in History (scrolled to through `onScrollTo`, given a y within this section). Share saves
 * the whole sheet (both genders) to Photos or shares it as a PDF.
 * Top 10 shows every event's top 10 for the gender (performers or performances), shared as a PDF;
 * History shows every event's records newest first, shared as a PDF.
 */
export function RecordsSection({ onScrollTo }: { onScrollTo?: (y: number) => void }) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const { data, isPending, error } = useQuery({ queryKey: ["records"], queryFn: () => api.getRecords() })
  const [view, setView] = useState<SectionView>("records")
  const [gender, setGender] = useState<"F" | "M">("F")
  const [mode, setMode] = useState<TopTimesMode>("performers")
  const [highlightedKey, setHighlightedKey] = useState<string | null>(null)
  // The history card to scroll to once it's laid out, and where the board and its cards sit.
  const jumpKeyRef = useRef<string | null>(null)
  const boardYRef = useRef<number | null>(null)
  const cardYsRef = useRef(new Map<string, number>())
  const highlightTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [shareOpen, setShareOpen] = useState(false)
  const [shareBusy, setShareBusy] = useState<"photos" | "pdf" | null>(null)
  const [saved, setSaved] = useState(false)
  const captureRef = useRef<View>(null)
  const shareSheetDismissRef = useRef<(() => void) | null>(null)
  const savedTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (savedTimeoutRef.current) clearTimeout(savedTimeoutRef.current)
      if (highlightTimeoutRef.current) clearTimeout(highlightTimeoutRef.current)
    }
  }, [])

  /** Scroll to the jumped-to card once both the board and the card have been laid out. */
  function scrollToJumpedCard() {
    const key = jumpKeyRef.current
    const boardY = boardYRef.current
    const cardY = key ? cardYsRef.current.get(key) : undefined
    if (!key || boardY === null || cardY === undefined) return
    jumpKeyRef.current = null
    onScrollTo?.(boardY + cardY)
    setHighlightedKey(key)
    if (highlightTimeoutRef.current) clearTimeout(highlightTimeoutRef.current)
    highlightTimeoutRef.current = setTimeout(() => setHighlightedKey(null), HIGHLIGHT_MS)
  }

  /** Tapping a record: its card in History, for the record's gender (the page's for the mixed relay). */
  function openHistory(recordGender: RecordGender, event: string) {
    jumpKeyRef.current = recordHistoryCardKey(recordGender, event)
    boardYRef.current = null
    cardYsRef.current.clear()
    setView("history")
  }

  function changeView(next: SectionView) {
    jumpKeyRef.current = null
    setView(next)
  }

  /**
   * Closes the share sheet and waits for it to finish dismissing — iOS won't present
   * another native sheet over a modal that's still animating closed (same as relays).
   */
  function closeShareSheetAndWait(): Promise<void> {
    setShareOpen(false)
    if (Platform.OS !== "ios") return Promise.resolve()
    return new Promise((resolve) => {
      const finish = () => {
        shareSheetDismissRef.current = null
        clearTimeout(fallback)
        resolve()
      }
      const fallback = setTimeout(finish, 600)
      shareSheetDismissRef.current = finish
    })
  }

  async function saveToPhotos() {
    setShareBusy("photos")
    try {
      if (!(await saveCaptureToPhotos(captureRef))) {
        Alert.alert("Permission needed", "Allow photo access in Settings to save the records image.")
        return
      }
      setSaved(true)
      if (savedTimeoutRef.current) clearTimeout(savedTimeoutRef.current)
      savedTimeoutRef.current = setTimeout(() => setSaved(false), 2000)
    } catch (err) {
      Alert.alert("Could not save image", err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setShareBusy(null)
    }
  }

  async function sharePdf() {
    setShareBusy("pdf")
    try {
      const file = await recordsPdfFile(
        view === "top" ? { kind: "top", gender, mode } : view === "history" ? { kind: "history", gender } : { kind: "records" }
      )
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert("Sharing unavailable", "This device can't open the share sheet.")
        return
      }
      await closeShareSheetAndWait()
      await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf" })
    } catch (err) {
      Alert.alert("Could not share PDF", err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setShareBusy(null)
    }
  }

  const groups = useMemo(() => {
    // The mixed relay is both teams' record, so it shows under either.
    const shown = (data?.rows ?? []).filter((row) => row.genders.includes(gender) || row.genders.includes("X"))
    return shown.reduce<Array<{ group: RecordGroup; rows: TeamRecordRow[] }>>((out, row) => {
      const last = out.at(-1)
      if (last?.group === row.group) last.rows.push(row)
      else out.push({ group: row.group, rows: [row] })
      return out
    }, [])
  }, [data, gender])

  const shareTitle = view === "top" ? "Share top 10" : view === "history" ? "Share record history" : "Share records"
  const pdfItem: ActionSheetItem = {
    key: "pdf",
    label: "Share PDF",
    icon: <Icon name="fileText" size={20} color={c.text} />,
    busy: shareBusy === "pdf",
    disabled: Boolean(shareBusy) && shareBusy !== "pdf",
    onPress: () => void sharePdf(),
  }

  return (
    <View>
      <SegmentedToggle selectedIndex={VIEWS.findIndex((v) => v.value === view)} fill style={styles.viewToggle}>
        {VIEWS.map((v) => (
          <SegmentedOption
            key={v.value}
            flex
            selected={v.value === view}
            accessibilityLabel={v.label}
            onPress={() => changeView(v.value)}
          >
            <Text style={[styles.toggleText, v.value === view && styles.toggleTextOn]}>{v.label}</Text>
          </SegmentedOption>
        ))}
      </SegmentedToggle>
      <View style={styles.header}>
        <View style={styles.toggleWrap}>
          <SegmentedToggle selectedIndex={GENDERS.findIndex((g) => g.value === gender)} fill style={styles.toggle}>
            {GENDERS.map((g) => (
              <SegmentedOption
                key={g.value}
                flex
                selected={g.value === gender}
                accessibilityLabel={`${g.label}'s records`}
                onPress={() => {
                  jumpKeyRef.current = null
                  setGender(g.value)
                }}
              >
                <Text style={[styles.toggleText, g.value === gender && styles.toggleTextOn]}>{g.label}</Text>
              </SegmentedOption>
            ))}
          </SegmentedToggle>
        </View>
        {data ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={shareTitle}
            hitSlop={6}
            onPress={() => {
              setShareOpen(true)
            }}
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <Icon name="share" size={18} color={c.textSecondary} />
          </Pressable>
        ) : null}
      </View>

      {view === "top" ? (
        <>
          <SegmentedToggle selectedIndex={MODES.findIndex((m) => m.value === mode)} fill style={styles.modeToggle}>
            {MODES.map((m) => (
              <SegmentedOption
                key={m.value}
                flex
                selected={m.value === mode}
                accessibilityLabel={m.label}
                onPress={() => setMode(m.value)}
              >
                <Text style={[styles.toggleText, m.value === mode && styles.toggleTextOn]}>{m.label}</Text>
              </SegmentedOption>
            ))}
          </SegmentedToggle>
          <RecordTopTimesBoard gender={gender} mode={mode} />
        </>
      ) : null}

      {view === "history" ? (
        <View
          onLayout={(e) => {
            boardYRef.current = e.nativeEvent.layout.y
            scrollToJumpedCard()
          }}
        >
          <RecordHistoryBoard
            gender={gender}
            highlightedKey={highlightedKey}
            onCardLayout={(key, y) => {
              cardYsRef.current.set(key, y)
              if (key === jumpKeyRef.current) scrollToJumpedCard()
            }}
          />
        </View>
      ) : null}

      {view === "records" && error ? <ErrorBlock message={recordsErrorMessage(error, "Couldn't load records")} /> : null}
      {view === "records" && isPending ? (
        <View style={styles.card}>
          <LoadingBlock />
        </View>
      ) : null}
      {view === "records" && data && groups.length === 0 ? <EmptyState title="No records yet" /> : null}

      {(view === "records" ? groups : []).map(({ group, rows }) => (
        <View key={group} style={styles.group}>
          <Text style={styles.groupTitle}>{group.toUpperCase()}</Text>
          <View style={styles.card}>
            {rows.map((row, index) => {
              const recordGender: RecordGender = row.genders.includes("X") ? "X" : gender
              const record = row.records[recordGender]
              const target: RecordTarget = { def: row, gender: recordGender, record }
              const season = record?.isThisSeason ? styles.thisSeason : null
              return (
                <Pressable
                  key={`${row.genders.join("")}|${row.event}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${recordTitle(target)} history`}
                  onPress={() => openHistory(recordGender, row.event)}
                  style={({ pressed }) => [styles.row, index > 0 && styles.rowDivider, pressed && styles.rowPressed]}
                >
                  <View style={styles.rowMain}>
                    <Text style={styles.event}>{row.label}</Text>
                    {record ? (
                      record.swimmers.map((swimmer, i) => (
                        <Text key={i} numberOfLines={1} style={[styles.name, season]}>
                          {recordSwimmerLabel(record, swimmer)}
                        </Text>
                      ))
                    ) : (
                      <Text style={styles.empty}>No record</Text>
                    )}
                  </View>
                  <View style={styles.rowSide}>
                    <Text style={[styles.time, season]}>
                      {record?.manual ? <Text style={styles.manualMark}>{MANUAL_RECORD_MARK}</Text> : null}
                      {record ? formatRecordTime(record.timeMs) : "—"}
                    </Text>
                    {record ? <Text style={[styles.year, season]}>{record.year}</Text> : null}
                  </View>
                </Pressable>
              )
            })}
          </View>
        </View>
      ))}

      {view === "records" && data?.rows.some((row) => Object.values(row.records).some((record) => record?.manual)) ? (
        <Text style={styles.footnote}>
          <Text style={styles.manualMark}>{MANUAL_RECORD_MARK}</Text> {MANUAL_RECORD_LABEL}
        </Text>
      ) : null}

      <ActionSheet
        visible={shareOpen}
        onClose={() => setShareOpen(false)}
        onDismiss={() => shareSheetDismissRef.current?.()}
        title={shareTitle}
        groups={[
          view !== "records"
            ? [pdfItem]
            : [
                {
                  key: "photos",
                  label: saved ? "Saved to Photos" : "Save to Photos",
                  icon: <Icon name={saved ? "check" : "image"} size={20} color={c.text} />,
                  busy: shareBusy === "photos",
                  disabled: Boolean(shareBusy) && shareBusy !== "photos",
                  onPress: () => void saveToPhotos(),
                },
                pdfItem,
              ],
        ]}
      />

      {/* Off-screen sheet captured to PNG — never shown in the layout. */}
      {data && shareOpen && view === "records" ? (
        <View pointerEvents="none" style={styles.offscreen}>
          <RecordsExportCapture ref={captureRef} rows={data.rows} asOf={recordsAsOfLabel(data.lastSwimDate)} />
        </View>
      ) : null}
    </View>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    header: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.sm,
      marginBottom: spacing.md,
    },
    toggleWrap: { flex: 1, minWidth: 0 },
    viewToggle: { alignSelf: "stretch", marginBottom: spacing.sm },
    modeToggle: { alignSelf: "stretch", marginBottom: spacing.md },
    toggle: { alignSelf: "stretch" },
    iconButton: {
      alignItems: "center",
      borderRadius: radii.md,
      height: 36,
      justifyContent: "center",
      width: 36,
    },
    pressed: { opacity: 0.72 },
    toggleText: { color: c.textSecondary, fontSize: 14, fontWeight: "700" },
    toggleTextOn: { color: c.primaryContrast },
    group: { marginBottom: spacing.md },
    groupTitle: {
      color: c.accent,
      fontSize: 11,
      fontWeight: "800",
      letterSpacing: 1,
      marginBottom: spacing.xs,
      paddingHorizontal: spacing.xs,
    },
    card: {
      backgroundColor: c.bgContainer,
      borderColor: c.border,
      borderRadius: radii.lg,
      borderWidth: 1,
      overflow: "hidden",
    },
    row: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.sm,
      minHeight: 56,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
    },
    rowDivider: { borderTopColor: c.border, borderTopWidth: StyleSheet.hairlineWidth },
    rowPressed: { backgroundColor: c.bgHover },
    rowMain: { flex: 1, gap: 1, minWidth: 0 },
    event: { color: c.text, fontSize: 15, fontWeight: "700", marginBottom: 1 },
    name: { color: c.textSecondary, fontSize: 13 },
    empty: { color: c.textTertiary, fontSize: 13 },
    rowSide: { alignItems: "flex-end", gap: 2 },
    time: { color: c.text, fontSize: 15, fontVariant: ["tabular-nums"], fontWeight: "700" },
    year: { color: c.textSecondary, fontSize: 13, fontVariant: ["tabular-nums"] },
    thisSeason: { color: c.accent, fontWeight: "800" },
    /** The gold "*" before a manually added record's time. */
    manualMark: { color: c.accent },
    footnote: { color: c.textSecondary, fontSize: 13, marginBottom: spacing.md },
    offscreen: { position: "absolute", top: 0, left: -10000 },
  })
}
