import { useMemo } from "react"
import { StyleSheet, Text, View } from "react-native"
import { useQuery } from "@tanstack/react-query"
import {
  formatRecordTime,
  MANUAL_RECORD_LABEL,
  MANUAL_RECORD_MARK,
  RECORD_HISTORY_CURRENT,
  recordDateLabel,
  recordSwimmerLabel,
  topTimesEventTitle,
  type RecordGender,
  type TeamRecordItem,
} from "@swimbuzz/shared"
import { ErrorBlock, Skeleton, usePalette, softGold } from "@swimbuzz/ui"
import { radii, spacing, type ColorPalette } from "@swimbuzz/tokens"
import { api } from "../lib/api"
import { recordsErrorMessage } from "./RecordSheets"

/** An event's card in the board: its gender ("X" for the mixed relay) and event. */
export function recordHistoryCardKey(gender: RecordGender, event: string): string {
  return `${gender}|${event}`
}

/** The swimmers on one line ("A, B, C, D" for a relay); a relay with no names known is one "–". */
function swimmersLine(record: TeamRecordItem): string {
  const labels = record.swimmers.map((swimmer) => recordSwimmerLabel(record, swimmer))
  return labels.length === 0 || labels.every((label) => label === "–") ? "–" : labels.join(", ")
}

/**
 * Every record event's history for one gender: a card per event, in records-table order, each record
 * newest first with its swimmer(s), meet and date, and time; the current record (the first) marked
 * "Current", this season's in gold. `onCardLayout` reports each card's y within the board, so the
 * records section can scroll to one; `highlightedKey` outlines the card just jumped to.
 */
export function RecordHistoryBoard({
  gender,
  highlightedKey,
  onCardLayout,
}: {
  gender: "F" | "M"
  highlightedKey?: string | null
  onCardLayout?: (key: string, y: number) => void
}) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const { data, isPending, error } = useQuery({
    queryKey: ["records", "history", "all", gender],
    queryFn: () => api.getAllRecordHistory(gender),
  })
  if (error) return <ErrorBlock message={recordsErrorMessage(error, "Couldn't load the record history")} />
  if (isPending) return <RecordHistorySkeleton styles={styles} />

  return (
    <View>
      {data.events.map((event) => {
        const key = recordHistoryCardKey(event.gender, event.event)
        return (
          <View
            key={key}
            onLayout={(e) => onCardLayout?.(key, e.nativeEvent.layout.y)}
            style={[styles.card, styles.eventCard, highlightedKey === key && styles.cardHighlighted]}
          >
            <View style={styles.eventHeader}>
              <Text accessibilityRole="header" style={styles.eventTitle}>
                {topTimesEventTitle(event)}
              </Text>
            </View>
            {event.records.length === 0 ? <Text style={styles.empty}>No record yet.</Text> : null}
            {event.records.map((record, index) => {
              const season = record.isThisSeason ? styles.thisSeason : null
              return (
                <View key={record.id} style={[styles.row, index > 0 && styles.rowDivider]}>
                  <View style={styles.main}>
                    <View style={styles.nameLine}>
                      <Text numberOfLines={event.relay ? 2 : 1} style={[styles.name, season]}>
                        {swimmersLine(record)}
                      </Text>
                      {index === 0 ? (
                        <View style={styles.pill}>
                          <Text style={styles.pillText}>{RECORD_HISTORY_CURRENT}</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text numberOfLines={1} style={[styles.meta, season]}>
                      {record.meetName ? `${recordDateLabel(record)} · ${record.meetName}` : recordDateLabel(record)}
                    </Text>
                  </View>
                  <Text style={[styles.time, season]}>
                    {record.manual ? <Text style={styles.manualMark}>{MANUAL_RECORD_MARK}</Text> : null}
                    {formatRecordTime(record.timeMs)}
                  </Text>
                </View>
              )
            })}
          </View>
        )
      })}
      {data.events.some((event) => event.records.some((record) => record.manual)) ? (
        <Text style={styles.footnote}>
          <Text style={styles.manualMark}>{MANUAL_RECORD_MARK}</Text> {MANUAL_RECORD_LABEL}
        </Text>
      ) : null}
    </View>
  )
}

/** Name widths per line, varied so the cards don't look stamped. */
const NAME_WIDTHS = ["45%", "55%", "40%", "60%", "50%", "35%"] as const
/** Rows per skeleton card, uneven like real histories. */
const CARD_ROWS = [5, 3, 6]

/** Mirrors the board: event cards, each a title band over name + meet · date lines and a time. */
function RecordHistorySkeleton({ styles }: { styles: ReturnType<typeof makeStyles> }) {
  return (
    <View accessibilityState={{ busy: true }}>
      {CARD_ROWS.map((rows, card) => (
        <View key={card} style={[styles.card, styles.eventCard]}>
          <View style={styles.eventHeader}>
            <Skeleton style={styles.skeletonTitle} />
          </View>
          {Array.from({ length: rows }, (_, line) => (
            <View key={line} style={[styles.row, line > 0 && styles.rowDivider]}>
              <View style={[styles.main, styles.skeletonMain]}>
                <Skeleton style={{ height: 13, width: NAME_WIDTHS[(line + card * 2) % NAME_WIDTHS.length] }} />
                <Skeleton style={{ height: 11, width: NAME_WIDTHS[(line + card * 2 + 3) % NAME_WIDTHS.length] }} />
              </View>
              <Skeleton style={{ height: 13, width: 48 }} />
            </View>
          ))}
        </View>
      ))}
    </View>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    card: {
      backgroundColor: c.bgContainer,
      borderColor: c.border,
      borderRadius: radii.lg,
      borderWidth: 1,
      overflow: "hidden",
    },
    cardHighlighted: { borderColor: c.primary },
    eventCard: { marginBottom: spacing.sm },
    eventHeader: {
      alignItems: "center",
      backgroundColor: c.fillSecondary,
      borderBottomColor: c.border,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: "row",
      justifyContent: "space-between",
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs + 2,
    },
    eventTitle: { color: c.text, fontSize: 15, fontWeight: "700" },
    empty: { color: c.textTertiary, fontSize: 13, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
    row: {
      alignItems: "flex-start",
      flexDirection: "row",
      gap: spacing.sm,
      paddingHorizontal: spacing.sm,
      paddingVertical: 7,
    },
    rowDivider: { borderTopColor: c.border, borderTopWidth: StyleSheet.hairlineWidth },
    main: { flex: 1, gap: 2, minWidth: 0 },
    nameLine: { alignItems: "center", flexDirection: "row", gap: 6, minWidth: 0 },
    name: { color: c.text, flexShrink: 1, fontSize: 14 },
    meta: { color: c.textSecondary, fontSize: 12 },
    pill: { backgroundColor: softGold(c).backgroundColor, borderColor: softGold(c).borderColor, borderWidth: 1, borderRadius: 999, paddingHorizontal: 6 },
    pillText: { color: c.accent, fontSize: 11, fontWeight: "700", lineHeight: 16 },
    time: { color: c.text, fontSize: 14, fontVariant: ["tabular-nums"], fontWeight: "700", minWidth: 58, textAlign: "right" },
    thisSeason: { color: c.accent, fontWeight: "800" },
    /** The gold "*" before a manually added record's time. */
    manualMark: { color: c.accent },
    footnote: { color: c.textSecondary, fontSize: 13, marginBottom: spacing.md },
    /** The title band is fillSecondary like the Skeleton, so its bar takes the border shade to show. */
    skeletonTitle: { backgroundColor: c.border, height: 15, marginVertical: 2, width: "50%" },
    skeletonMain: { gap: 6, paddingVertical: 3 },
  })
}
