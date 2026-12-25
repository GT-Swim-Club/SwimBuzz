import { Fragment, useMemo } from "react"
import { StyleSheet, Text, View } from "react-native"
import { BottomSheet, usePalette } from "@swimbuzz/ui"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { GroupLabel, Panel } from "./Panel"

export type EventOrderRow = {
  women: number | null
  event: string
  men: number | null
  /** A break after the event (an intrasquad's). */
  breakMinutes?: number
}

export type EventOrderSession = {
  label: string
  rows: EventOrderRow[]
}

export type EventOrder = {
  sessions: EventOrderSession[]
}

export function isEventOrder(value: unknown): value is EventOrder {
  if (!value || typeof value !== "object") return false
  const sessions = (value as EventOrder).sessions
  if (!Array.isArray(sessions)) return false
  return sessions.every(
    (s) =>
      typeof s.label === "string" &&
      Array.isArray(s.rows) &&
      s.rows.every(
        (r) =>
          typeof r.event === "string" &&
          (r.women === null || typeof r.women === "number") &&
          (r.men === null || typeof r.men === "number")
      )
  )
}

function cleanEventName(name: string): string {
  return name.replace(/[*^†‡]+(?:\s*)$/u, "").trim()
}

function showSessionLabel(label: string): boolean {
  return label.trim().toLowerCase() !== "order of events"
}

/** The meet's order of events in a sheet: women's number, event, men's number, by session. */
export function EventOrderSheet({
  order,
  visible,
  onClose,
}: {
  order: EventOrder
  visible: boolean
  onClose: () => void
}) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  return (
    <BottomSheet visible={visible} scroll onClose={onClose} title="Order of Events">
        {order.sessions.map((session, sessionIndex) => (
          <View key={`${session.label}-${sessionIndex}`} style={styles.session}>
            {showSessionLabel(session.label) ? <GroupLabel>{session.label}</GroupLabel> : null}
            <Panel>
              <View style={[styles.row, styles.head]}>
                <Text style={[styles.headText, styles.number]}>Women</Text>
                <Text style={[styles.headText, styles.event]}>Event</Text>
                <Text style={[styles.headText, styles.number]}>Men</Text>
              </View>
              {session.rows.map((row, i) => (
                <Fragment key={i}>
                  <View style={[styles.row, styles.divided]}>
                    <Text style={[styles.numberText, styles.number]}>{row.women ?? ""}</Text>
                    <Text style={[styles.eventText, styles.event]}>{cleanEventName(row.event)}</Text>
                    <Text style={[styles.numberText, styles.number]}>{row.men ?? ""}</Text>
                  </View>
                  {row.breakMinutes ? (
                    <View style={[styles.row, styles.divided]}>
                      <Text style={[styles.breakText, styles.event]}>{row.breakMinutes} Min Break</Text>
                    </View>
                  ) : null}
                </Fragment>
              ))}
            </Panel>
          </View>
        ))}
    </BottomSheet>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    session: { marginBottom: spacing.md },
    row: { alignItems: "center", flexDirection: "row", minHeight: 38, paddingHorizontal: spacing.xs },
    head: { backgroundColor: c.fillSecondary, minHeight: 30 },
    headText: { color: c.textTertiary, fontSize: 12, fontWeight: "600" },
    divided: { borderTopColor: c.borderSecondary, borderTopWidth: StyleSheet.hairlineWidth },
    number: { textAlign: "center", width: 56 },
    event: { flex: 1, textAlign: "center" },
    numberText: { color: c.accent, fontSize: 14, fontVariant: ["tabular-nums"], fontWeight: "600" },
    breakText: { color: c.accent, fontSize: 14, fontWeight: "600" },
    eventText: { color: c.text, fontSize: 15 },
  })
}
