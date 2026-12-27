import type { ViewInstance, ScrollViewInstance } from "react-native"
import { useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode, type RefObject } from "react"
import { Alert, Animated, Image, Pressable, StyleSheet, Text, View } from "react-native"
import { isLiquidGlassAvailable } from "expo-glass-effect"
import * as Clipboard from "expo-clipboard"
import * as Sharing from "expo-sharing"
import AsyncStorage from "@react-native-async-storage/async-storage"
import {
  alternateLabel,
  formatOrdinal,
  formatPoints,
  eventGenderWord,
  relayLegLabel,
  relayLegOrdinal,
  relayLegSubSplitList,
  relayLegSubSplitTimes,
  roundFilterIncludes,
  roundFilterChips,
  roundFilterLabel,
  rosterSummaryScopeLabel,
  rosterSummaryText,
  rosterSummarySessions,
  rosterSummaryTitle,
  sessionIncludes,
  sessionRound,
  rosterNameFirstLast,
  splitRosterName,
  SUMMARY_ROUNDS,
  HEAT_LANE_EDITS_OVERRIDE_IMPORTS,
  type CoachHeatLane,
  type HeatLaneFields,
  type MeetHeaderDetails,
  groupByHeat,
  type MeetSessionOrder,
  type RosterSummaryPdfRequest,
  type RosterSummaryPdfSection,
  type SessionRound,
  type SetHeatLaneInput,
  type SummaryRoundKind,
  relayDisplayName,
  relayLetterTeam,
  teamOfAthletes,
  teamPillTones,
} from "@swimbuzz/shared"
import {
  Chip,
  EmptyState,
  Muted,
  Section,
  usePalette,
  SheetPresence,
  useToast,
} from "@swimbuzz/ui"
import { spacing } from "@swimbuzz/tokens"
import { api } from "../lib/api"
import { CAPTURE_LAYOUT_MS, rosterSummaryPdfFile, saveCaptureToPhotos } from "../lib/roster-summary-share"
import { HeatLaneSheet, type HeatLaneSlot } from "./HeatLaneSheet"
import { RosterSummaryExportCapture } from "./RosterSummaryExportCapture"
import { Icon } from "./Icon"
import { ExpandingSearch } from "./ExpandingSearch"
import { GlassBubble } from "./GlassBubble"
import { HeaderMenu, type MenuSection } from "./HeaderMenu"
import { type JumpRail, jumpLetter, letterRailItems, useRailPosition, type JumpRailItem } from "./JumpRail"
import { scrollToView, type ScrollInset, useScrolledTo } from "../lib/scroll-to-view"
import { medalColor } from "./HighlightTile"
import { EventBadge } from "./intrasquad/ui"
import { SegmentedOption, SegmentedToggle } from "./SegmentedToggle"
import { SoftWash } from "./SoftWash"
import { StickyGlassGroup } from "./StickyGlassGroup"
import { SwimDetailSheet, timeDrop, type SwimDetail, type SwimDetailRound } from "./SwimDetailSheet"
import { TeamPill } from "./TeamPill"
import { initialsFromName } from "./UserAvatar"

/** Per meet: the list's view and filters, kept for a while (like the web's saved view), not for good. */
const VIEW_KEY_PREFIX = "swimbuzz.summaryView:"
const VIEW_TTL_MS = 12 * 60 * 60 * 1000

type SavedSummaryView = {
  savedAt: number
  mode: "athlete" | "event"
  mineOnly: boolean
  gender: "all" | "F" | "M"
  session: string | null
  hiddenRounds: SummaryRoundKind[]
}

async function readSavedView(meetId: string): Promise<SavedSummaryView | null> {
  try {
    const v = JSON.parse((await AsyncStorage.getItem(`${VIEW_KEY_PREFIX}${meetId}`)) || "null") as
      | Partial<SavedSummaryView>
      | null
    if (!v || typeof v.savedAt !== "number" || Date.now() - v.savedAt > VIEW_TTL_MS) return null
    return {
      savedAt: v.savedAt,
      mode: v.mode === "event" ? "event" : "athlete",
      mineOnly: v.mineOnly === true,
      gender: v.gender === "F" || v.gender === "M" ? v.gender : "all",
      session: typeof v.session === "string" ? v.session : null,
      hiddenRounds: Array.isArray(v.hiddenRounds)
        ? v.hiddenRounds.filter((k): k is SummaryRoundKind => k === "P" || k === "F" || k === "T")
        : [],
    }
  } catch {
    return null
  }
}

/** A filter that's on, as a removable chip under the search field. */
type ActiveFilter = { key: string; label: string; clear: () => void }

/** The list's two views, with the web switch's icons. */
const MODES = [
  { value: "athlete", label: "By athlete", icon: "user" },
  { value: "event", label: "By event", icon: "eventOrder" },
] as const

/** A row's text sizes, the same on both sides: its title and time, and the line under each. */
const ROW_TEXT = { title: 17.5, detail: 14, detailLine: 19 }

/** A row's time with its time drop and place under it. */
function EntryTime({
  time,
  isSeed,
  place,
  podium,
  drop,
  note,
}: {
  time: string | null
  isSeed: boolean
  place: string | null
  /** The place, when it's a final's top three. */
  podium?: number
  drop: ReturnType<typeof timeDrop>
  note: string
}) {
  const c = usePalette()
  if (!time && !note) return null
  const medal = medalColor(c, podium)
  return (
    <View style={{ alignItems: "flex-end", flexShrink: 0 }}>
      {time ? (
        <Text
          style={{
            color: isSeed ? c.textSecondary : c.text,
            fontSize: ROW_TEXT.title,
            fontVariant: ["tabular-nums"],
            fontWeight: isSeed ? "500" : "700",
          }}
        >
          {time}
        </Text>
      ) : null}
      {place || drop || note ? (
        <Text style={{ color: c.textTertiary, fontSize: ROW_TEXT.detail, fontVariant: ["tabular-nums"], lineHeight: ROW_TEXT.detailLine, marginTop: 1 }}>
          {drop ? <Text style={{ color: drop.color }}>{drop.label}</Text> : null}
          {drop && place ? "  " : null}
          {place ? <Text style={medal ? { color: medal, fontWeight: "600" } : undefined}>{place}</Text> : null}
          {(drop || place) && note ? " · " : null}
          {note}
        </Text>
      ) : null}
    </View>
  )
}

export type RosterSummaryEntry = {
  athleteId: string
  athleteName: string
  event: string
  eventNumber?: number
  /** "X" for a combined (mixed) individual event, listed as one "Mixed" event. */
  eventGender?: "X"
  entryType?: "individual" | "relay_team"
  seedTime?: string
  /** The finals heat sheet's seed (the prelims time), and a finals row's own prelims seed. */
  finalsSheetSeedTime?: string
  prelimSeedTime?: string
  heat?: number
  heatTotal?: number
  lane?: number
  prelimHeat?: number
  prelimHeatTotal?: number
  prelimLane?: number
  finalHeat?: number
  finalHeatTotal?: number
  finalLane?: number
  /** The heat's start time from the heat sheet ("03:19 PM"). */
  startTime?: string | null
  /** Each round's start time once the entry holds both rounds' heats (then `startTime` is unset). */
  prelimStartTime?: string | null
  finalStartTime?: string | null
  /** Coach-added heat & lane per round, shown only where no import has that field. */
  coachHeatLane?: CoachHeatLane
  /** Heat-sheet round text ("Timed Finals"). */
  round?: string
  resultRound?: string
  resultTime?: string
  prelimTime?: string
  finalTime?: string
  resultPlace?: number
  prelimPlace?: number
  finalPlace?: number
  /** Points scored (results PDF Points column), per round like the places. */
  resultPoints?: number
  prelimPoints?: number
  finalPoints?: number
  resultStatus?: string
  prelimStatus?: string
  finalStatus?: string
  /** Its final is a timed final: the event has no prelims. */
  timedFinal?: boolean
  /** Swim-off (tie-breaker) result row. */
  isSwimOff?: boolean
  /** A relay leg 1 split as its own row; shown on the relay's row instead. */
  isRelayLeadoff?: boolean
  alternate?: boolean
  /** An alternate's place in line (1st, 2nd alternate). */
  alternateNumber?: number
  rosterOnly?: boolean
  relayLetter?: string | null
  relayRound?: string
  gender?: string
  relaySwimmers?: Array<{
    leg: number
    name: string
    athleteId?: string
    splitTime?: string
    /** The leg's own interval splits (the 50s of a 100 leg), when the results time them. */
    splits?: Array<{ distance: number; splitTime: string }>
  }>
  /** Individual race splits (interval times), per round where the swim has both. */
  splits?: Array<{ distance: number; splitTime: string }>
  prelimSplits?: Array<{ distance: number; splitTime: string }>
  finalSplits?: Array<{ distance: number; splitTime: string }>
  /** On a prelims or finals row split from an entry with both (`splitRounds`): that entry, for the detail. */
  both?: RosterSummaryEntry
}

/** An entry as its rows, like the web's: prelims and finals each get their own. */
function splitRounds(entry: RosterSummaryEntry): RosterSummaryEntry[] {
  if (entry.entryType === "relay_team" || entry.isRelayLeadoff || entry.isSwimOff || entry.timedFinal) return [entry]
  const hasFinal = importedRoundKinds(entry).includes("F") || Boolean(finalStatusOf(entry)) || entry.alternate
  if (!hasFinal || !(importedRoundKinds(entry).includes("P") || entry.prelimStatus)) return [entry]
  // A result or start time naming no round is the finals' when the entry's round is, else the prelims'
  // (a heat sheet) or the finals' (a result).
  const resultInPrelims = entry.resultRound === "P"
  const startInFinals = /final/i.test(entry.round ?? "")
  const shared: RosterSummaryEntry = {
    ...entry,
    both: entry,
    resultTime: undefined,
    resultPlace: undefined,
    resultPoints: undefined,
    resultStatus: undefined,
  }
  return [
    {
      ...shared,
      resultRound: "P",
      alternate: undefined,
      prelimTime: entry.prelimTime ?? (resultInPrelims ? entry.resultTime : undefined),
      prelimPlace: entry.prelimPlace ?? (resultInPrelims ? entry.resultPlace : undefined),
      prelimPoints: entry.prelimPoints ?? (resultInPrelims ? entry.resultPoints : undefined),
      prelimSplits: entry.prelimSplits ?? (resultInPrelims ? entry.splits : undefined),
      heat: entry.prelimHeat ?? entry.heat,
      heatTotal: entry.prelimHeatTotal ?? entry.heatTotal,
      lane: entry.prelimLane ?? entry.lane,
      startTime: entry.prelimStartTime || (startInFinals ? undefined : entry.startTime),
      coachHeatLane: { P: entry.coachHeatLane?.P },
      splits: undefined,
      finalTime: undefined,
      finalStatus: undefined,
      finalPlace: undefined,
      finalPoints: undefined,
      finalSplits: undefined,
      finalHeat: undefined,
      finalHeatTotal: undefined,
      finalLane: undefined,
      finalStartTime: undefined,
    },
    {
      ...shared,
      resultRound: "F",
      // The finals seed is the prelims time; the drop is still from the prelims seed.
      seedTime: entry.finalsSheetSeedTime ?? entry.prelimTime,
      prelimSeedTime: entry.prelimSeedTime ?? entry.seedTime,
      finalTime: entry.finalTime ?? (resultInPrelims ? undefined : entry.resultTime),
      finalPlace: entry.finalPlace ?? (resultInPrelims ? undefined : entry.resultPlace),
      finalPoints: entry.finalPoints ?? (resultInPrelims ? undefined : entry.resultPoints),
      finalSplits: entry.finalSplits ?? (resultInPrelims ? undefined : entry.splits),
      heat: entry.finalHeat,
      heatTotal: entry.finalHeatTotal,
      lane: entry.finalLane,
      startTime: entry.finalStartTime || (startInFinals ? entry.startTime : undefined),
      coachHeatLane: { F: entry.coachHeatLane?.F },
      splits: undefined,
      prelimTime: undefined,
      prelimStatus: undefined,
      prelimPlace: undefined,
      prelimPoints: undefined,
      prelimSplits: undefined,
      prelimHeat: undefined,
      prelimHeatTotal: undefined,
      prelimLane: undefined,
      prelimStartTime: undefined,
    },
  ]
}

/** Heat & lane — for that round's swim when the view is filtered to a prelims or finals session. */
function formatHeatLane(entry: RosterSummaryEntry, round?: SessionRound | null): string | null {
  if (entry.alternate) return alternateLabel(entry.alternateNumber)
  const { heat, heatTotal, lane } = heatLaneFor(entry, round)
  const parts: string[] = []
  if (heat != null && heat > 0) {
    parts.push(heatTotal != null ? `H${heat}/${heatTotal}` : `H${heat}`)
  }
  // Some pools have a lane 0; without a heat it only means the lane isn't known.
  if (lane != null && (lane > 0 || (lane === 0 && heat))) parts.push(`L${lane}`)
  return parts.length ? parts.join(" · ") : null
}

function heatLaneFor(entry: RosterSummaryEntry, round?: SessionRound | null) {
  const imported = importedHeatLaneFor(entry, round)
  const coach = coachHeatLaneFor(entry, round)
  // Imports win, unless coach values may replace them (testing).
  const [first, second] = HEAT_LANE_EDITS_OVERRIDE_IMPORTS ? [coach, imported] : [imported, coach]
  return {
    heat: first.heat ?? second.heat ?? null,
    heatTotal: first.heatTotal ?? second.heatTotal,
    lane: first.lane ?? second.lane ?? null,
  }
}

/** Heat & lane from the heat sheets and results — for that round's swim when the view names one. */
export function importedHeatLaneFor(entry: RosterSummaryEntry, round?: SessionRound | null): HeatLaneFields {
  const heat =
    round === "F"
      ? entry.finalHeat ?? entry.heat
      : round === "P"
        ? entry.prelimHeat ?? entry.heat
        : entry.heat ?? entry.finalHeat ?? entry.prelimHeat
  const heatTotal =
    round === "F"
      ? entry.finalHeatTotal ?? entry.heatTotal
      : round === "P"
        ? entry.prelimHeatTotal ?? entry.heatTotal
        : entry.heatTotal
  const lane =
    round === "F"
      ? entry.finalLane ?? entry.lane
      : round === "P"
        ? entry.prelimLane ?? entry.lane
        : entry.lane ?? entry.finalLane ?? entry.prelimLane
  const startTime =
    round === "F"
      ? entry.finalStartTime || entry.startTime
      : round === "P"
        ? entry.prelimStartTime || entry.startTime
        : entry.startTime || entry.finalStartTime || entry.prelimStartTime
  return {
    heat: heat != null && heat > 0 ? heat : undefined,
    heatTotal: heatTotal ?? undefined,
    lane: lane ?? undefined,
    startTime: startTime || undefined,
  }
}

/** "Lane 4", for a row listed under its heat. */
function laneLabel(entry: RosterSummaryEntry, round?: SessionRound | null): string | null {
  const { lane } = heatLaneFor(entry, round)
  return lane != null ? `Lane ${lane}` : null
}

/** The coach's heat & lane for that round, or (with no round) whichever round has one. */
function coachHeatLaneFor(entry: RosterSummaryEntry, round?: SessionRound | null): HeatLaneFields {
  const coach = entry.coachHeatLane
  if (!coach) return {}
  if (round) return coach[round] ?? {}
  const pick = <K extends keyof HeatLaneFields>(field: K) =>
    coach.T?.[field] ?? coach.F?.[field] ?? coach.P?.[field]
  return { heat: pick("heat"), heatTotal: pick("heatTotal"), lane: pick("lane"), startTime: pick("startTime") }
}

/**
 * The rounds of a row a coach can add heat & lane to (only the session's round when the view names
 * one), or null when every field already comes from an import.
 */
function heatLaneSlots(entry: RosterSummaryEntry, round?: SessionRound | null): HeatLaneSlot[] | null {
  if (entry.isRelayLeadoff || entry.isSwimOff || entry.rosterOnly) return null
  // Saved by the rounds imports give the row, so a coach-picked round doesn't move them; a row with
  // none keeps its heat & lane (and the coach's round) on T.
  const imported = importedRoundKinds(entry)
  const kinds: SummaryRoundKind[] = imported.length === 0 ? ["T"] : round ? [round] : imported
  const slots: HeatLaneSlot[] = kinds
    // Alternates are finals-only and have no heat or lane.
    .filter((kind) => !(kind === "F" && entry.alternate))
    .map((slot) => ({
      slot,
      imported: importedHeatLaneFor(entry, slot === "T" ? null : slot),
      coach: entry.coachHeatLane?.[slot] ?? {},
      roundEditable: imported.length === 0,
    }))
  const missing = slots.some(
    (s) =>
      HEAT_LANE_EDITS_OVERRIDE_IMPORTS ||
      s.roundEditable ||
      (["heat", "heatTotal", "lane", "startTime"] as const).some((f) => s.imported[f] == null)
  )
  return missing ? slots : null
}

/** Which row a heat & lane is saved to. */
function heatLaneRow(entry: RosterSummaryEntry): Omit<SetHeatLaneInput, "slot"> {
  return entry.entryType === "relay_team"
    ? { kind: "relay", event: entry.event, relayLetter: entry.relayLetter ?? null, gender: entry.gender ?? "" }
    : { kind: "individual", athleteId: entry.athleteId, event: entry.event }
}

/**
 * The heat's start time — that round's when the view names one, picked like the heat & lane — or
 * the coach's when no heat sheet has one.
 */
function startTimeFor(entry: RosterSummaryEntry, round?: SessionRound | null): string | undefined {
  if (entry.alternate) return undefined
  const imported = importedHeatLaneFor(entry, round).startTime
  const coach = coachHeatLaneFor(entry, round).startTime
  return (HEAT_LANE_EDITS_OVERRIDE_IMPORTS ? coach || imported : imported || coach) || undefined
}

/** The entry's place — in that round when the view is filtered to a prelims or finals session. */
function placeFor(entry: RosterSummaryEntry, round?: SessionRound | null): number | undefined {
  if (round === "P") return entry.prelimPlace
  if (round === "F") return entry.finalPlace ?? (entry.prelimPlace == null ? entry.resultPlace : undefined)
  return entry.finalPlace ?? entry.resultPlace ?? entry.prelimPlace
}

/** Numbers ascending, with missing ones (and non-positive heats/lanes) last. */
function compareMissingLast(a: number | null | undefined, b: number | null | undefined): number {
  const av = a != null && a > 0 ? a : undefined
  const bv = b != null && b > 0 ? b : undefined
  if (av == null || bv == null) return av == null ? (bv == null ? 0 : 1) : -1
  return av - bv
}

/** Rounds in the order an event lists them, as on the web: finals, then prelims, then timed finals. */
const ROUND_ORDER: Record<SummaryRoundKind, number> = { F: 0, P: 1, T: 2 }

/**
 * One event's entries in swim order, round by round: by place once that round's results are in, else
 * by heat and lane. Entries without a place (DQ, NS) follow the placed ones; alternates come last.
 */
function sortEventEntries(entries: RosterSummaryEntry[], round?: SessionRound | null) {
  const roundOrder = (entry: RosterSummaryEntry) => {
    const kind = labeledRoundKind(entry, shownRoundKind(entry, round))
    return kind ? ROUND_ORDER[kind] : 3
  }
  const placed = new Set(entries.filter((entry) => placeFor(entry, round) != null).map(roundOrder))
  return entries.slice().sort((a, b) => {
    if (Boolean(a.alternate) !== Boolean(b.alternate)) return a.alternate ? 1 : -1
    const byRound = roundOrder(a) - roundOrder(b)
    if (byRound !== 0) return byRound
    if (placed.has(roundOrder(a))) {
      const byPlace = compareMissingLast(placeFor(a, round), placeFor(b, round))
      if (byPlace !== 0) return byPlace
    }
    const ah = heatLaneFor(a, round)
    const bh = heatLaneFor(b, round)
    // Some pools have a lane 0, which goes first.
    const lane = ({ heat, lane }: typeof ah) => (heat && lane != null ? lane + 1 : lane)
    return compareMissingLast(ah.heat, bh.heat) || compareMissingLast(lane(ah), lane(bh))
  })
}

/**
 * The rounds an entry stands for — entries carry prelims and finals together until `splitRounds` —
 * with the coach's round for one no import has given any. Empty when unknown (a seed before any heat sheet).
 */
export function entryRoundKinds(entry: RosterSummaryEntry): SummaryRoundKind[] {
  const kinds = importedRoundKinds(entry)
  const coach = entry.coachHeatLane?.T?.round
  return kinds.length === 0 && coach ? [coach] : kinds
}

/** The rounds the heat sheets and results give an entry, leaving out a coach-picked one. */
function importedRoundKinds(entry: RosterSummaryEntry): SummaryRoundKind[] {
  const kinds: SummaryRoundKind[] = []
  const round = entry.resultRound || entry.relayRound
  if (
    round === "P" ||
    entry.prelimTime ||
    entry.prelimPlace != null ||
    entry.prelimHeat != null ||
    entry.isSwimOff
  ) {
    kinds.push("P")
  }
  if (round === "F" || entry.finalTime || entry.finalPlace != null || entry.finalHeat != null) {
    kinds.push("F")
  }
  // A result with no round (a time, or a status like NS) is a timed final.
  if (kinds.length === 0 && (/timed/i.test(entry.round ?? "") || entry.resultTime || entry.resultStatus)) kinds.push("T")
  return kinds
}

/** A final's DQ and the like. A swimmer scratched from finals (NS) reads as unswum there, as on the web. */
function finalStatusOf(entry: RosterSummaryEntry): string | undefined {
  return entry.finalStatus === "NS" ? undefined : entry.finalStatus
}

/** The round whose time a row shows (the view's, when it names one), or null when it isn't known. */
function shownRoundKind(entry: RosterSummaryEntry, round?: SessionRound | null): SummaryRoundKind | null {
  if (round) return round
  if (entry.finalTime || finalStatusOf(entry)) return "F"
  const prelimSwum = Boolean(entry.prelimTime || entry.prelimStatus || (entry.resultRound === "P" && entry.resultTime))
  if (prelimSwum && (entry.resultRound === "P" || !entry.resultTime)) return "P"
  const kinds = entryRoundKinds(entry)
  return kinds.includes("F") ? "F" : (kinds[0] ?? null)
}

/** A row's round as it's named: a timed final can come in on the finals sheet. */
function labeledRoundKind(entry: RosterSummaryEntry, kind: SummaryRoundKind | null): SummaryRoundKind | null {
  return kind === "F" && (entry.timedFinal || /timed/i.test(entry.round ?? "")) ? "T" : kind
}

function roundLabel(entry: RosterSummaryEntry, kind: SummaryRoundKind | null): string | null {
  if (entry.isSwimOff) return "Swim-off"
  const shown = labeledRoundKind(entry, kind)
  return SUMMARY_ROUNDS.find((r) => r.kind === shown)?.label ?? null
}

/** The seed a round's time drop is measured from: a finals swim's is its prelims seed, when it has one. */
function dropSeed(entry: RosterSummaryEntry, kind: SummaryRoundKind | null): string | undefined {
  return (kind === "F" ? entry.prelimSeedTime : undefined) ?? entry.seedTime ?? entry.finalsSheetSeedTime
}

/** What a row scored, prelims and finals together. */
function entryPoints(entry: RosterSummaryEntry): number {
  return (entry.prelimPoints ?? 0) + (entry.finalPoints ?? entry.resultPoints ?? 0)
}

/** An event's rows: whose swims are listed together by event. */
function eventKey(entry: RosterSummaryEntry): string {
  // A combined (mixed) individual event is one group, whatever the swimmers' genders.
  return `${entry.event}|${entry.eventGender ?? entry.gender ?? ""}|${entry.entryType ?? "individual"}`
}

function formatTimes(entry: RosterSummaryEntry): string | null {
  const parts: string[] = []
  if (entry.seedTime) parts.push(`Seed ${entry.seedTime}`)
  if (entry.prelimTime) parts.push(`P ${entry.prelimTime}`)
  if (entry.finalTime) parts.push(`F ${entry.finalTime}`)
  if (entry.resultTime && !entry.prelimTime && !entry.finalTime) {
    parts.push(entry.isSwimOff ? `Swim-off ${entry.resultTime}` : entry.resultTime)
  }
  // A relay scratched from finals (finals NS) reads as unswum, as on the web.
  const finalsNoSwim =
    entry.entryType === "relay_team" && entry.relayRound === "F" && entry.resultStatus === "NS"
  if (entry.resultStatus && !finalsNoSwim) parts.push(entry.resultStatus)
  return parts.length ? parts.join(" · ") : null
}

function formatPlace(entry: RosterSummaryEntry): string | null {
  if (entry.finalPlace != null) return `${entry.finalPlace}`
  if (entry.resultPlace != null) return `${entry.resultPlace}`
  if (entry.prelimPlace != null) return `P${entry.prelimPlace}`
  return null
}

/** "20 pts" for the round whose place shows. */
function formatEntryPoints(entry: RosterSummaryEntry): string | null {
  const points =
    entry.finalPlace != null
      ? entry.finalPoints
      : entry.resultPlace != null
        ? entry.resultPoints
        : entry.prelimPoints
  return points != null ? `${formatPoints(points)} pts` : null
}

function entryTitle(entry: RosterSummaryEntry): string {
  if (entry.entryType === "relay_team") {
    // A relay no import has given a round shows the coach's prelims or finals.
    const coachRound = entry.coachHeatLane?.T?.round
    const relayRound = entry.relayRound || (coachRound === "P" || coachRound === "F" ? coachRound : "")
    const round = relayRound ? ` (${relayRound})` : ""
    // Our team's side goes before "Relay": "200 Free White Relay A".
    return `${relayDisplayName(entry.event, entry.relayLetter, false, entry.gender)}${round}`
  }
  return entry.event
}

function relayLegNames(entry: RosterSummaryEntry): string[] {
  return (entry.relaySwimmers ?? [])
    .slice()
    .sort((a, b) => a.leg - b.leg)
    .map((s) => s.name)
}

/** Each leg's split in leg order ("" when there isn't one), beside the names from relayLegNames. */
function relayLegSplits(entry: RosterSummaryEntry): string[] {
  return (entry.relaySwimmers ?? [])
    .slice()
    .sort((a, b) => a.leg - b.leg)
    .map((s) => {
      const split = s.splitTime?.trim()
      return split && /\d/.test(split) ? split : ""
    })
}

/** Each leg's sub-splits in leg order ([] for a leg without them), beside relayLegNames. */
function relayLegSubSplits(entry: RosterSummaryEntry): string[][] {
  return (entry.relaySwimmers ?? [])
    .slice()
    .sort((a, b) => a.leg - b.leg)
    .map((s) => relayLegSubSplitTimes(s.splits))
}

/**
 * An individual swim's interval splits — that round's when the view is filtered to prelims or
 * finals, else the finals' — leaving out missing ones ("No Data").
 */
function swimSplits(entry: RosterSummaryEntry, round?: SessionRound | null) {
  if (entry.entryType === "relay_team") return undefined
  const splits =
    round === "P"
      ? entry.prelimSplits ?? (entry.resultRound !== "F" ? entry.splits : undefined)
      : round === "F"
        ? entry.finalSplits ?? (entry.resultRound !== "P" ? entry.splits : undefined)
        : entry.finalSplits ?? entry.splits ?? entry.prelimSplits
  return (splits ?? [])
    .map((s) => ({ distance: s.distance, time: s.splitTime?.trim() ?? "" }))
    .filter((s) => /\d/.test(s.time))
}

/**
 * The leg an athlete swam on a relay with their split, e.g. "1st - 25.31". The leg's own 50s are
 * left to the exports.
 */
function athleteLegLabel(entry: RosterSummaryEntry, athleteId: string | undefined): string | null {
  if (entry.entryType !== "relay_team" || !athleteId) return null
  const swimmer = entry.relaySwimmers?.find((s) => s.athleteId === athleteId)
  if (!swimmer) return null
  const split = swimmer.splitTime?.trim()
  return relayLegLabel(swimmer.leg, split && /\d/.test(split) ? split : null)
}

/** The time or status (DQ, NS…) posted for a row, neither before it has swum. */
function postedResult(entry: RosterSummaryEntry, round?: SessionRound | null): { swum?: string; status?: string } {
  // A relay scratched from finals (finals NS) reads as unswum, as on the web.
  const finalsNoSwim = entry.entryType === "relay_team" && entry.relayRound === "F" && entry.resultStatus === "NS"
  const resultStatus = finalsNoSwim ? undefined : entry.resultStatus
  if (round === "P") return { swum: entry.prelimTime ?? entry.resultTime, status: entry.prelimStatus ?? resultStatus }
  const finalStatus = finalStatusOf(entry)
  // Disqualified in the final: that stands, not the prelims time.
  if (finalStatus && !entry.finalTime) return { status: finalStatus }
  const swum = entry.finalTime ?? entry.resultTime ?? entry.prelimTime
  return { swum, status: finalStatus ?? resultStatus ?? (swum || round ? undefined : entry.prelimStatus) }
}

/**
 * What a row on screen shows, like the web's: the round's time on the right with its time drop
 * and place under it, and the round on the line below the title (a relay's legs are in the row's detail). Points are
 * totaled on the bar above, and listed in the row's detail. With no
 * swim yet, the seed takes the time's spot, lighter, and the heat & lane are listed; once there's a
 * result they're only in the row's detail.
 */
function entryDisplay(
  entry: RosterSummaryEntry,
  mode: "athlete" | "event",
  round?: SessionRound | null,
  /** Listed under its heat, so only the lane is named. */
  inHeat = false
) {
  const { swum, status } = postedResult(entry, round)
  const time = swum ?? status ?? entry.seedTime ?? null
  const isSeed = !swum && !status && Boolean(entry.seedTime)

  const place = placeFor(entry, round)
  const prelimOnly = round !== "P" && entry.finalPlace == null && entry.resultPlace == null && entry.prelimPlace != null
  const placeLabel = !isSeed && place != null ? formatOrdinal(place) : null
  // Only a final's top three is a podium finish, not a prelims place.
  const prelimSwim =
    round === "P" || prelimOnly || (entry.finalPlace == null && (entry.resultRound === "P" || entry.relayRound === "P"))
  const podium = placeLabel && !prelimSwim ? place : undefined
  const note = isSeed ? "Seed" : swum && status ? status : ""

  const posted = Boolean(swum || status)
  const kind = shownRoundKind(entry, round)
  const detail = [
    posted && !entry.alternate ? null : inHeat ? laneLabel(entry, round) : formatHeatLane(entry, round),
    posted ? null : startTimeFor(entry, round)?.replace(/^0/, ""),
  ]
    .filter(Boolean)
    .join(" · ")
  // Under an athlete a relay is just the event, as on web; by event it lists who swam, in leg order.
  const legs =
    mode === "event" && entry.entryType === "relay_team"
      ? relayLegNames(entry).map(rosterNameFirstLast).join(", ")
      : ""
  return { time, isSeed, place: placeLabel, podium, note, round: roundLabel(entry, kind), detail, legs, dropSeed: swum ? dropSeed(entry, kind) : undefined }
}

/** A swim or relay for its detail sheet: prelims and finals side by side when it has both. */
function swimDetail(entry: RosterSummaryEntry): SwimDetail {
  const relay = entry.entryType === "relay_team"
  const kinds = entryRoundKinds(entry)
  const both = !relay && !entry.isSwimOff && kinds.includes("P") && kinds.includes("F")
  const finalsNoSwim = relay && entry.relayRound === "F" && entry.resultStatus === "NS"
  const round = (kind: SummaryRoundKind | null): SwimDetailRound => {
    // With one round on the row, whichever of its times and places it has are that round's.
    const only = both ? null : kind
    const slot = both && kind !== "T" ? kind : null
    const prelims = kind === "P"
    const time = prelims
      ? (entry.prelimTime ?? (entry.resultRound === "P" || only ? entry.resultTime : undefined))
      : (entry.finalTime ?? (entry.resultRound === "P" ? undefined : entry.resultTime))
    const { heat, heatTotal, lane } = heatLaneFor(entry, slot)
    return {
      label: roundLabel(entry, kind) ?? "",
      time,
      status:
        time || finalsNoSwim
          ? undefined
          : ((prelims ? entry.prelimStatus : entry.finalStatus) ?? (both ? undefined : entry.resultStatus)),
      place: prelims
        ? (entry.prelimPlace ?? (only ? entry.resultPlace : undefined))
        : (entry.finalPlace ?? (entry.resultRound === "P" ? undefined : entry.resultPlace)),
      points: prelims
        ? (entry.prelimPoints ?? (only ? entry.resultPoints : undefined))
        : (entry.finalPoints ?? entry.resultPoints),
      podium: !prelims && !(relay && entry.relayRound === "P"),
      seed: kind === "F" ? (entry.finalsSheetSeedTime ?? (both ? entry.prelimTime : entry.seedTime)) : entry.seedTime,
      deltaSeed: dropSeed(entry, kind),
      heat: heat ? (heatTotal ? `${heat} of ${heatTotal}` : String(heat)) : undefined,
      startTime: startTimeFor(entry, slot)?.replace(/^0/, ""),
      lane: lane ?? undefined,
      splits: swimSplits(entry, both && kind !== "T" ? kind : null) ?? [],
    }
  }
  const splits = relayLegSplits(entry)
  return {
    eventNumber: entry.eventNumber,
    name: relay ? relayDisplayName("", entry.relayLetter) : entry.athleteName,
    event: `${eventGenderWord(entry.eventGender ?? entry.gender) ?? ""} ${entry.event}`.trim(),
    rounds: both ? [round("P"), round("F")] : [round(shownRoundKind(entry))],
    legs: relay ? relayLegNames(entry).map((name, i) => ({ name: rosterNameFirstLast(name), split: splits[i] ?? "" })) : [],
  }
}

/** `athleteId` is the athlete whose group the row sits in, so a relay shows their leg and split. */
function entrySubtitle(
  entry: RosterSummaryEntry,
  mode: "athlete" | "event",
  withLegs = true,
  athleteId?: string,
  withHeatLane = true,
  round?: SessionRound | null
): string {
  const bits = [
    mode === "event" ? entry.athleteName : athleteLegLabel(entry, athleteId),
    withHeatLane ? formatHeatLane(entry, round) : null,
    withHeatLane ? startTimeFor(entry, round) : null,
    formatTimes(entry),
    formatPlace(entry) ? `Place ${formatPlace(entry)}` : null,
    formatEntryPoints(entry),
  ].filter(Boolean)
  if (withLegs && entry.entryType === "relay_team" && entry.relaySwimmers?.length) {
    bits.push(relayLegNames(entry).join(", "))
  }
  return bits.join(" · ")
}

/** "Last, First" with "(Preferred)" muted, like the web roster page — nested inside a Text. */
function RosterNameText({ name, mutedColor }: { name: string; mutedColor: string }) {
  const { name: base, preferred } = splitRosterName(name)
  return (
    <>
      {base}
      {preferred ? (
        <Text style={{ fontWeight: "400", color: mutedColor }}>{` (${preferred})`}</Text>
      ) : null}
    </>
  )
}

/**
 * A list row as a PDF row: title and subtitle, plus relay legs, with heat & lane in their own
 * column. The subtitle leaves out the athlete's name, which the label (or section title) already
 * carries. Relay titles are compact, with the letter folded in: "200 Medley A (P)".
 */
/** Women, then men, then mixed, then unknown — the order a shared event number's groups list in. */
function genderOrder(gender: string): number {
  return gender === "F" ? 0 : gender === "M" ? 1 : gender === "X" ? 2 : 3
}

function pdfRow(
  entry: RosterSummaryEntry,
  title: string,
  athleteId?: string,
  round?: SessionRound | null
) {
  const isRelay = entry.entryType === "relay_team"
  const { swum, status } = postedResult(entry, round)
  const posted = Boolean(swum || status)
  // The athlete's leg and split lead the line below the relay's name.
  const swimmer =
    isRelay && athleteId ? entry.relaySwimmers?.find((s) => s.athleteId === athleteId) : undefined
  const legNumber = swimmer?.leg
  const split = swimmer?.splitTime?.trim()
  const legSplit = split && /\d/.test(split) ? split : undefined
  const legSubSplits = isRelay ? relayLegSubSplits(entry) : []
  // Compact ("200 Medley White A (P)") or spelled out ("200 Medley White Relay A (P)").
  const relayTitle = (compact: boolean) =>
    [relayDisplayName(entry.event, entry.relayLetter, compact, entry.gender), entry.relayRound ? `(${entry.relayRound})` : null]
      .filter(Boolean)
      .join(" ")
  return {
    label: isRelay ? relayTitle(true) : title,
    // Spelled out where the line has room.
    fullLabel: isRelay ? relayTitle(false) : undefined,
    // As on the web summary: the leg after the relay's name ("200 Medley A (4th)"), the split under
    // the time, and the leg's own 50s (when the results time them) in split columns below.
    labelNote: legNumber && legNumber > 0 ? relayLegOrdinal(legNumber) : undefined,
    resultNote: legSplit,
    meta: entrySubtitle(entry, "athlete", false, undefined, false) || undefined,
    // As on screen: gone once the result is in (an alternate's place in line stays).
    heatLane: posted && !entry.alternate ? undefined : (formatHeatLane(entry, round)?.replace("/", " of ") ?? undefined),
    startTime: posted ? undefined : startTimeFor(entry, round),
    legs: isRelay ? relayLegNames(entry) : undefined,
    legSplits: isRelay ? relayLegSplits(entry) : undefined,
    legSubSplits: legSubSplits.some((times) => times.length) ? legSubSplits : undefined,
    splits: isRelay ? (legSplit ? relayLegSubSplitList(swimmer?.splits) : undefined) : swimSplits(entry, round),
  }
}

/** The rail's props, and `track` to call with each scroll offset so it knows where the page is. */
export type SummaryRail = ComponentProps<typeof JumpRail> & { track: (offset: number) => void }

/** An athlete's profile picture, or their initials, as wide as an event badge so rows line up. */
function SummaryAvatar({ image, name }: { image?: string; name: string }) {
  const c = usePalette()
  return (
    <View
      style={{
        alignItems: "center",
        backgroundColor: c.primaryBg,
        borderColor: c.primaryBorder,
        borderRadius: 12,
        borderWidth: 1,
        height: 24,
        justifyContent: "center",
        overflow: "hidden",
        width: 24,
      }}
    >
      {image ? (
        <Image source={{ uri: image }} style={{ height: 24, width: 24 }} />
      ) : (
        <Text style={{ color: c.accent, fontSize: 10, fontWeight: "600" }}>
          {initialsFromName(rosterNameFirstLast(splitRosterName(name).name))}
        </Text>
      )}
    </View>
  )
}

/** What's on a group's glass bar: its avatar or event number, name and points. */
function BarContent({
  left,
  title,
  adornment,
  points,
  mine = false,
}: {
  left?: ReactNode
  title: ReactNode
  /** Beside the title (a team pill). */
  adornment?: ReactNode
  points?: number
  mine?: boolean
}) {
  const c = usePalette()
  return (
    <>
      {left}
      <Text
        accessibilityRole="header"
        numberOfLines={1}
        style={{ color: mine ? c.accent : c.text, flexShrink: 1, fontSize: 15, fontWeight: "700" }}
      >
        {title}
      </Text>
      {adornment}
      {points ? (
        <Text
          style={{
            color: c.textSecondary,
            fontSize: 13,
            fontVariant: ["tabular-nums"],
            fontWeight: "500",
            marginLeft: "auto",
          }}
        >
          {formatPoints(points)} pts
        </Text>
      ) : null}
    </>
  )
}

/** A swim or relay, tapped to open its detail. */
function SwimRow({
  left,
  title,
  adornment,
  shown,
  highlighted = false,
  onPress,
}: {
  left?: ReactNode
  title: string
  /** Beside the title (a team pill). */
  adornment?: ReactNode
  shown: ReturnType<typeof entryDisplay>
  /** The viewer's own swim, by event. */
  highlighted?: boolean
  onPress: () => void
}) {
  const c = usePalette()
  const line = { color: c.textTertiary, fontSize: ROW_TEXT.detail, fontVariant: ["tabular-nums" as const], lineHeight: ROW_TEXT.detailLine, marginTop: 1 }
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? c.bgHover : highlighted ? c.primaryBg : undefined }]}
    >
      {left}
      <View style={styles.rowBody}>
        <View style={styles.rowTitle}>
          <Text numberOfLines={2} style={{ color: c.text, flexShrink: 1, fontSize: ROW_TEXT.title, fontWeight: "600" }}>
            {title}
          </Text>
          {adornment}
        </View>
        {shown.round || shown.detail ? (
          <Text style={line}>{[shown.round, shown.detail].filter(Boolean).join(" · ")}</Text>
        ) : null}
        {shown.legs ? <Text style={line}>{shown.legs}</Text> : null}
      </View>
      <EntryTime
        time={shown.time}
        isSeed={shown.isSeed}
        place={shown.place}
        podium={shown.podium}
        drop={timeDrop(c, shown.dropSeed, shown.time)}
        note={shown.note}
      />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  modes: { alignSelf: "center" },
  // Its left edge lines up with the bar's avatar or badge.
  row: {
    alignItems: "center",
    borderCurve: "continuous",
    borderRadius: 14,
    flexDirection: "row",
    gap: 10,
    paddingLeft: 5,
    paddingRight: 14,
    paddingVertical: 10,
  },
  rowBody: { flex: 1, minWidth: 0 },
  rowTitle: { alignItems: "center", flexDirection: "row", gap: spacing.xs },
  heat: { fontSize: 13, fontWeight: "600", paddingHorizontal: 5, paddingTop: spacing.xs },
})

export function RosterSummarySection({
  entries,
  viewerAthleteId,
  meetId,
  meetName,
  hasHeatSheet,
  eventOrder = null,
  details,
  iconUrl = null,
  canEdit = false,
  onHeatLaneSaved,
  scrollRef,
  scrollInset,
  stickyY,
  onJumpRail,
  athleteTeams = {},
  athleteImages = {},
}: {
  entries: RosterSummaryEntry[]
  viewerAthleteId?: string | null
  meetId: string
  meetName: string
  /** A prelims or finals heat sheet is on the meet. */
  hasHeatSheet: boolean
  /** Meet packet order of events, whose sessions ("Sunday Finals") the list can filter to. */
  eventOrder?: MeetSessionOrder | null
  /** Date and location for the PNG export's header. */
  details: MeetHeaderDetails
  iconUrl?: string | null
  /** Coaches can add the heat & lane no import has given a row, from its detail. */
  canEdit?: boolean
  /** After a coach saves a heat & lane, to reload the meet. */
  onHeatLaneSaved?: () => void
  /** The screen's scroll view, for the jump bar to scroll to a group (no jump bar without it). */
  scrollRef?: RefObject<Pick<ScrollViewInstance, "scrollTo"> | null>
  /**
   * The scroll view's floating-header inset: `top` is how far content starts below the screen top,
   * `rest` the offset at the very top (iOS: -top). Jumps land a group just below that.
   */
  scrollInset?: ScrollInset
  /** How far down this section the page's floating header reaches, as it scrolls: where names stick. */
  stickyY?: Animated.AnimatedSubtraction
  /** The letters or event numbers to jump between, for the screen's JumpRail. */
  onJumpRail?: (rail: SummaryRail) => void
  /**
   * Each athlete's team ("Gold") at a meet whose results name several of ours — a pill after their
   * name by athlete, and after each athlete or relay by event, here and in the exports.
   */
  athleteTeams?: Record<string, string>
  /** Each athlete's profile picture, for those who have one (the rest show initials). */
  athleteImages?: Record<string, string>
}) {
  const c = usePalette()
  const teamTones = teamPillTones(Object.values(athleteTeams))
  const teamNames = Object.values(athleteTeams)
  /** The team a relay's letter names ("White A" is White's), swimmers listed or not. */
  const letterTeam = (entry: RosterSummaryEntry) =>
    entry.entryType === "relay_team" ? relayLetterTeam(entry.relayLetter, teamNames) : null
  /**
   * A row's team by event: the athlete's, or a relay's — the one its letter names, else the one
   * most of its swimmers are on.
   */
  const entryTeam = (entry: RosterSummaryEntry) =>
    entry.entryType === "relay_team"
      ? (letterTeam(entry)?.team ??
        teamOfAthletes((entry.relaySwimmers ?? []).map((s) => s.athleteId), athleteTeams))
      : athleteTeams[entry.athleteId]
  const teamFields = (team: string | undefined) => (team ? { team, teamTone: teamTones[team] } : {})
  // "Entries" → "Heats" once a heat sheet is in → "Results" once results are posted.
  const title = rosterSummaryTitle({
    hasHeatSheet,
    hasResults: entries.some(
      (entry) =>
        entry.resultTime || entry.prelimTime || entry.finalTime || entry.resultStatus
    ),
  })
  const [mode, setMode] = useState<"athlete" | "event">("athlete")
  const [query, setQuery] = useState("")
  const [mineOnly, setMineOnly] = useState(false)
  const [genderFilter, setGenderFilter] = useState<"all" | "F" | "M">("all")
  /** A packet session's label, or null for every session. */
  const [sessionFilter, setSessionFilter] = useState<string | null>(null)
  const [hiddenRounds, setHiddenRounds] = useState<ReadonlySet<SummaryRoundKind>>(new Set())

  // The view and filters come back for this meet (for 12 hours); saving waits for the restore so the
  // defaults don't overwrite the saved view first.
  const [viewRestored, setViewRestored] = useState(false)
  useEffect(() => {
    let cancelled = false
    void readSavedView(meetId).then((view) => {
      if (cancelled) return
      if (view) {
        setMode(view.mode)
        setMineOnly(view.mineOnly)
        setGenderFilter(view.gender)
        setSessionFilter(view.session)
        setHiddenRounds(new Set(view.hiddenRounds))
      }
      setViewRestored(true)
    })
    return () => {
      cancelled = true
    }
  }, [meetId])
  useEffect(() => {
    if (!viewRestored) return
    const view: SavedSummaryView = {
      savedAt: Date.now(),
      mode,
      mineOnly,
      gender: genderFilter,
      session: sessionFilter,
      hiddenRounds: [...hiddenRounds],
    }
    void AsyncStorage.setItem(`${VIEW_KEY_PREFIX}${meetId}`, JSON.stringify(view)).catch(() => {})
  }, [viewRestored, meetId, mode, mineOnly, genderFilter, sessionFilter, hiddenRounds])

  const sessions = useMemo(() => rosterSummarySessions(eventOrder), [eventOrder])
  const activeSession = sessionFilter && sessions.includes(sessionFilter) ? sessionFilter : null
  /** The round the chosen session names, for picking that round's heat & lane. */
  const activeRound = activeSession ? sessionRound(activeSession) : null
  // Rounds the summary has rows for; the round chips only show when there's more than one.
  const availableRounds = useMemo(() => {
    const present = new Set(entries.flatMap(entryRoundKinds))
    return SUMMARY_ROUNDS.map((r) => r.kind).filter((kind) => present.has(kind))
  }, [entries])
  const roundFilterOn = availableRounds.length > 1

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return entries.flatMap(splitRounds).filter((entry) => {
      // A leadoff shows on its relay's row, as that athlete's leg 1 split.
      if (entry.isRelayLeadoff) return false
      const kinds = entryRoundKinds(entry)
      if (roundFilterOn && !roundFilterIncludes(hiddenRounds, kinds, availableRounds)) return false
      if (
        activeSession &&
        eventOrder &&
        !sessionIncludes(eventOrder, activeSession, {
          eventNumber: entry.eventNumber,
          event: entry.event,
          gender: entry.gender,
          rounds: kinds.filter((kind): kind is SessionRound => kind !== "T"),
        })
      ) {
        return false
      }
      if (genderFilter !== "all") {
        // A mixed relay belongs to both.
        if (entry.entryType === "relay_team" ? entry.gender !== genderFilter && entry.gender !== "X" : entry.gender !== genderFilter) {
          return false
        }
      }
      if (mineOnly && viewerAthleteId) {
        if (entry.entryType === "relay_team") {
          const onRelay = (entry.relaySwimmers ?? []).some(
            (s) => s.athleteId === viewerAthleteId
          )
          if (!onRelay) return false
        } else if (entry.athleteId !== viewerAthleteId) {
          return false
        }
      }
      if (!q) return true
      const hay = [
        entry.athleteName,
        entry.event,
        entry.relayLetter,
        ...(entry.relaySwimmers ?? []).map((s) => s.name),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
      return hay.includes(q)
    })
  }, [entries, mineOnly, genderFilter, query, viewerAthleteId, roundFilterOn, hiddenRounds, availableRounds, activeSession, eventOrder])

  // Each relay sits in the group of every swimmer on it (only the viewer's with "My events"),
  // in event order with their individual events — there's no separate relays list.
  const athleteGroups = useMemo(() => {
    const map = new Map<string, { athleteId: string; name: string; entries: RosterSummaryEntry[] }>()
    const groupFor = (athleteId: string, name: string) => {
      let group = map.get(athleteId)
      if (!group) map.set(athleteId, (group = { athleteId, name, entries: [] }))
      return group
    }
    const relayKey = (entry: RosterSummaryEntry) =>
      `${entry.event}|${entry.gender ?? ""}|${entry.relayLetter ?? ""}|${entry.relayRound ?? ""}`
    for (const entry of filtered) {
      if (entry.entryType !== "relay_team") {
        groupFor(entry.athleteId, entry.athleteName).entries.push(entry)
        continue
      }
      for (const swimmer of entry.relaySwimmers ?? []) {
        if (!swimmer.athleteId) continue
        if (mineOnly && viewerAthleteId && swimmer.athleteId !== viewerAthleteId) continue
        const group = groupFor(swimmer.athleteId, swimmer.name)
        // The summary can carry the same relay once per swimmer.
        if (!group.entries.some((e) => e.entryType === "relay_team" && relayKey(e) === relayKey(entry))) {
          group.entries.push(entry)
        }
      }
    }
    const order = (entry: RosterSummaryEntry) =>
      entry.eventNumber && entry.eventNumber > 0 ? entry.eventNumber : Number.MAX_SAFE_INTEGER
    // The viewer's own group first (as on web), then everyone by name.
    const isViewer = (athleteId: string) => Boolean(viewerAthleteId) && athleteId === viewerAthleteId
    return [...map.values()]
      .map((group) => ({ ...group, entries: group.entries.slice().sort((a, b) => order(a) - order(b)) }))
      .sort(
        (a, b) => Number(isViewer(b.athleteId)) - Number(isViewer(a.athleteId)) || a.name.localeCompare(b.name)
      )
  }, [filtered, mineOnly, viewerAthleteId])

  const eventGroups = useMemo(() => {
    const map = new Map<string, RosterSummaryEntry[]>()
    for (const entry of filtered) {
      // Roster-only "Attending" rows aren't an event.
      if (entry.rosterOnly) continue
      const key = eventKey(entry)
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(entry)
    }
    // In meet order (by event number, as on web — events without one last), then by title.
    const number = (n?: number) => (n != null && n > 0 ? n : Number.MAX_SAFE_INTEGER)
    return [...map.entries()]
      .map(([key, list]) => ({
        key,
        // "Women 200 Medley Relay"
        title: list[0] ? `${eventGenderWord(list[0].eventGender ?? list[0].gender) ?? ""} ${list[0].event}`.trim() : key,
        eventNumber: list.find((entry) => entry.eventNumber != null && entry.eventNumber > 0)?.eventNumber,
        gender: list[0]?.eventGender ?? list[0]?.gender ?? "",
        entries: sortEventEntries(list, activeRound),
      }))
      // Women before men under the same event number (a mixed event scored by gender).
      .sort(
        (a, b) =>
          number(a.eventNumber) - number(b.eventNumber) ||
          genderOrder(a.gender) - genderOrder(b.gender) ||
          a.title.localeCompare(b.title)
      )
  }, [filtered, activeRound])

  // Points across the meet, whatever the filters show. An athlete's are for individual swims only, as
  // in the highlights' top scorers: relay points stay with the relay.
  const totals = useMemo(() => {
    const byAthlete = new Map<string, number>()
    const byEvent = new Map<string, number>()
    const add = (map: Map<string, number>, key: string, points: number) => map.set(key, (map.get(key) ?? 0) + points)
    for (const entry of entries) {
      const points = entry.isRelayLeadoff ? 0 : entryPoints(entry)
      if (!points) continue
      if (entry.entryType !== "relay_team") add(byAthlete, entry.athleteId, points)
      add(byEvent, eventKey(entry), points)
    }
    return { byAthlete, byEvent }
  }, [entries])

  // Where the list starts in this section, so names stick relative to it.
  const [listTop] = useState(() => new Animated.Value(0))
  const [listFrame, setListFrame] = useState<{ top: number; height: number } | null>(null)
  const listStickyY = useMemo(() => (stickyY ? Animated.subtract(stickyY, listTop) : undefined), [listTop, stickyY])

  /** An event's rows, under their heats at an intrasquad until its results are in, like a heat sheet. */
  function eventRowGroups(list: RosterSummaryEntry[]) {
    const heatOf = (entry: RosterSummaryEntry) => heatLaneFor(entry, activeRound)
    const swum = list.some((entry) => entry.resultTime || entry.resultStatus)
    return details.unofficial && !swum && list.some((entry) => heatOf(entry).heat)
      ? groupByHeat(list, heatOf)
      : [{ label: null, entries: list }]
  }

  // Jump bar: by athlete a letter per first letter of the names listed, by event a number per
  // numbered event, each keyed to the first group it names (whose View is kept in `groupViews`).
  const groupViews = useRef(new Map<string, ViewInstance>())
  const jumpTargets = useMemo(() => {
    /** Rail entry → the first group it names. */
    const groupKeys = new Map<string, string>()
    if (mode === "athlete") {
      for (const group of athleteGroups) {
        if (group.athleteId === viewerAthleteId) continue
        const letter = jumpLetter(group.name)
        if (!groupKeys.has(letter)) groupKeys.set(letter, group.athleteId)
      }
      return { groupKeys, items: letterRailItems(new Set(groupKeys.keys())) }
    }
    const items: JumpRailItem[] = []
    for (const group of eventGroups) {
      if (!group.eventNumber) continue
      // A mixed event scored by gender has a women's and a men's list under one number.
      const key = `${group.eventNumber}-${group.gender}`
      if (groupKeys.has(key)) continue
      groupKeys.set(key, group.key)
      items.push({ key, label: String(group.eventNumber), dragLabel: group.title })
    }
    return { groupKeys, items }
  }, [mode, athleteGroups, eventGroups, viewerAthleteId])

  // The rail floats over the whole screen, so the screen draws it (see onJumpRail).
  const jumpTo = useRef((_key: string, _animated: boolean) => {})
  jumpTo.current = (key, animated) =>
    scrollToView(
      scrollRef?.current,
      groupViews.current.get(jumpTargets.groupKeys.get(key) ?? ""),
      scrollInset ?? { top: 0, rest: 0 },
      animated
    )
  const railPosition = useRailPosition()
  const track = useScrolledTo({
    scrollRef,
    top: scrollInset?.top ?? 0,
    targets: () => [...jumpTargets.groupKeys].map(([key, group]) => [key, groupViews.current.get(group)] as const),
    onChange: railPosition.set,
  })
  useEffect(() => {
    onJumpRail?.({
      track,
      position: railPosition,
      label: mode === "athlete" ? "Jump to athletes by letter" : "Jump to event",
      items: jumpTargets.items,
      onJump: (key, animated) => jumpTo.current(key, animated),
    })
  }, [jumpTargets, mode, onJumpRail, railPosition, track])

  /** The ref callback that registers a group's View for the jump bar. */
  const groupViewRef = (groupKey: string) => (view: ViewInstance | null) => {
    if (view) groupViews.current.set(groupKey, view)
    else groupViews.current.delete(groupKey)
  }

  /** The list as it's shown — same mode, "My events" and search — for the PDF export. */
  function buildPdfRequest(): RosterSummaryPdfRequest {
    const q = query.trim()
    // "Heats by Event · Sunday Finals · My events".
    const heading = [
      `${title} by ${mode === "athlete" ? "Athlete" : "Event"}`,
      rosterSummaryScopeLabel(
        activeSession,
        roundFilterOn ? roundFilterLabel(hiddenRounds, availableRounds) : null
      ),
      genderFilter === "F" ? "Women" : genderFilter === "M" ? "Men" : null,
      mineOnly && viewerAthleteId ? "My events" : null,
      q ? `“${q}”` : null,
    ]
      .filter(Boolean)
      .join(" · ")
    // Entries and Heats exports lead with the order of events (the session's, when filtered to one).
    const orderOfEvents =
      title !== "Results" && eventOrder?.sessions.length
        ? { orderOfEvents: { session: activeSession ?? undefined } }
        : {}
    if (filtered.length === 0) return { heading, sections: [], ...orderOfEvents }
    const sections: RosterSummaryPdfSection[] =
      mode === "athlete"
        ? athleteGroups.map((group) => ({
            title: group.name,
            ...teamFields(athleteTeams[group.athleteId]),
            // Under an athlete, a relay is just the event — no list of its swimmers.
            rows: group.entries.map((entry) => ({
              ...pdfRow(entry, entryTitle(entry), group.athleteId, activeRound),
              legs: undefined,
              legSplits: undefined,
              legSubSplits: undefined,
            })),
          }))
        : eventGroups.map((group) => ({
            title: group.title,
            rows: eventRowGroups(group.entries).flatMap(({ label, entries }) => [
              ...(label ? [{ label, subheading: true }] : []),
              ...entries.map((entry) => ({
                ...pdfRow(
                  entry,
                  entry.entryType === "relay_team" ? entryTitle(entry) : entry.athleteName,
                  undefined,
                  activeRound
                ),
                ...(label ? { heatLane: laneLabel(entry, activeRound) ?? undefined } : {}),
                ...teamFields(entryTeam(entry)),
              })),
            ]),
          }))
    return { heading, sections, splitSections: mode !== "athlete", ...orderOfEvents }
  }

  /** The row whose heat & lane a coach is editing, with its rounds. */
  const [heatLaneEditing, setHeatLaneEditing] = useState<{
    entry: RosterSummaryEntry
    slots: HeatLaneSlot[]
  } | null>(null)
  /** The row whose detail is open. */
  const [detailEntry, setDetailEntry] = useState<RosterSummaryEntry | null>(null)
  /** Opens the heat & lane editor from the detail, for coaches when there's anything to add. */
  function heatLanePress(entry: RosterSummaryEntry) {
    if (!canEdit) return undefined
    const slots = heatLaneSlots(entry, activeRound)
    return slots ? () => setHeatLaneEditing({ entry, slots }) : undefined
  }

  async function saveHeatLane(inputs: SetHeatLaneInput[]) {
    for (const input of inputs) await api.setMeetHeatLane(meetId, input)
    setDetailEntry(null)
    onHeatLaneSaved?.()
  }

  const { showToast } = useToast()
  const [shareBusy, setShareBusy] = useState<"photos" | "pdf" | null>(null)
  // The list as of tapping Save to Photos, laid out off-screen just long enough to capture it.
  const [shareRequest, setShareRequest] = useState<RosterSummaryPdfRequest | null>(null)
  const exportCaptureRef = useRef<ViewInstance>(null)

  async function copyText() {
    try {
      await Clipboard.setStringAsync(rosterSummaryText({ meetName, details, request: buildPdfRequest() }))
      showToast("Copied")
    } catch (err) {
      Alert.alert("Could not copy text", err instanceof Error ? err.message : "Something went wrong")
    }
  }

  async function saveToPhotos() {
    setShareRequest(buildPdfRequest())
    setShareBusy("photos")
    try {
      await new Promise((resolve) => setTimeout(resolve, CAPTURE_LAYOUT_MS))
      if (!(await saveCaptureToPhotos(exportCaptureRef))) {
        Alert.alert("Permission needed", "Allow photo access in Settings to save team summary images.")
        return
      }
      showToast("Saved to Photos")
    } catch (err) {
      Alert.alert("Could not save image", err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setShareBusy(null)
      setShareRequest(null)
    }
  }

  async function sharePdf() {
    setShareBusy("pdf")
    try {
      const file = await rosterSummaryPdfFile(meetId, meetName, buildPdfRequest())
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert("Sharing unavailable", "This device can't open the share sheet.")
        return
      }
      await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf" })
    } catch (err) {
      Alert.alert("Could not share PDF", err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setShareBusy(null)
    }
  }

  function toggleRound(kind: SummaryRoundKind) {
    setHiddenRounds((hidden) => {
      const next = new Set(hidden)
      if (next.has(kind)) next.delete(kind)
      else next.add(kind)
      return next
    })
  }

  // The filters in effect, as chips under the search field.
  // One chip per shown round, each hiding just its own.
  const roundChips = roundFilterOn ? roundFilterChips(hiddenRounds, availableRounds) : []
  const activeFilters: ActiveFilter[] = [
    ...(mineOnly && viewerAthleteId ? [{ key: "mine", label: "My events", clear: () => setMineOnly(false) }] : []),
    ...(activeSession ? [{ key: "session", label: activeSession, clear: () => setSessionFilter(null) }] : []),
    ...roundChips.map((chip) => ({
      key: `round-${chip.kind ?? "none"}`,
      label: chip.label,
      clear: () => setHiddenRounds(chip.hide),
    })),
    ...(genderFilter !== "all"
      ? [{ key: "gender", label: genderFilter === "F" ? "Women" : "Men", clear: () => setGenderFilter("all") }]
      : []),
  ]
  function clearFilters() {
    setMineOnly(false)
    setSessionFilter(null)
    setHiddenRounds(new Set())
    setGenderFilter("all")
  }
  // Every choice leaves the menu open, so several filters can be set in one go.
  const filterSections: MenuSection[] = [
    {
      items: viewerAthleteId
        ? [
            { label: "Everyone", selected: !mineOnly, keepOpen: true, onPress: () => setMineOnly(false) },
            { label: "My events", selected: mineOnly, keepOpen: true, onPress: () => setMineOnly(true) },
          ]
        : [],
    },
    {
      items: (
        [
          ["all", "Women & men"],
          ["F", "Women"],
          ["M", "Men"],
        ] as const
      ).map(([value, label]) => ({
        label,
        selected: genderFilter === value,
        keepOpen: true,
        onPress: () => setGenderFilter(value),
      })),
    },
    {
      title: "Session",
      submenu: { symbol: "calendar" },
      items: sessions.length
        ? [null, ...sessions].map((session) => ({
            label: session ?? "All sessions",
            selected: activeSession === session,
            keepOpen: true,
            onPress: () => setSessionFilter(session),
          }))
        : [],
    },
    {
      title: "Rounds",
      items: roundFilterOn
        ? SUMMARY_ROUNDS.filter((r) => availableRounds.includes(r.kind)).map((r) => ({
            label: r.label,
            selected: !hiddenRounds.has(r.kind),
            keepOpen: true,
            onPress: () => toggleRound(r.kind),
          }))
        : [],
    },
    { items: activeFilters.length > 0 ? [{ label: "Clear filters", symbol: "xmark", onPress: clearFilters }] : [] },
  ]
  const listEmpty = mode === "athlete" ? athleteGroups.length === 0 : eventGroups.length === 0

  if (entries.length === 0) return null

  const menus = (
    <>
      <HeaderMenu
        icon="sliders"
        variant="default"
        label={activeFilters.length > 0 ? `Filters, ${activeFilters.length} on` : "Filters"}
        active={activeFilters.length > 0}
        sections={filterSections}
      />
      <HeaderMenu
        icon="share"
        variant="default"
        label="Share team summary"
        busy={shareBusy !== null}
        sections={[
          {
            items: [
              { label: "Copy as text", symbol: "doc.on.doc", onPress: () => void copyText() },
              {
                label: "Save to Photos",
                symbol: "photo",
                disabled: shareBusy !== null,
                onPress: () => void saveToPhotos(),
              },
              {
                label: "Share PDF",
                symbol: "square.and.arrow.up",
                disabled: shareBusy !== null,
                onPress: () => void sharePdf(),
              },
            ],
          },
        ]}
      />
    </>
  )

  return (
    <Section>
      {listFrame && !listEmpty ? <SoftWash {...listFrame} fadeAbove={listFrame.top + spacing.lg} /> : null}
      <ExpandingSearch value={query} onChange={setQuery} placeholder="Search athletes or events">
        {isLiquidGlassAvailable() ? <GlassBubble size={40}>{menus}</GlassBubble> : menus}
        <SegmentedToggle
          selectedIndex={MODES.findIndex((option) => option.value === mode)}
          style={styles.modes}
        >
          {MODES.map((option) => {
            const selected = option.value === mode
            return (
              <SegmentedOption
                key={option.value}
                selected={selected}
                accessibilityLabel={option.label}
                onPress={() => setMode(option.value)}
              >
                <Icon name={option.icon} size={18} color={selected ? c.accent : c.textSecondary} />
              </SegmentedOption>
            )
          })}
        </SegmentedToggle>
      </ExpandingSearch>
      {activeFilters.length > 0 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", marginBottom: spacing.xs }}>
          {activeFilters.map((filter) => (
            <Chip
              key={filter.key}
              label={`${filter.label}  ×`}
              selected
              accessibilityLabel={`Remove filter: ${filter.label}`}
              onPress={filter.clear}
            />
          ))}
          {activeFilters.length > 1 ? (
            <Pressable
              onPress={clearFilters}
              accessibilityRole="button"
              hitSlop={8}
              style={{ paddingHorizontal: spacing.xs, paddingVertical: spacing.xxs }}
            >
              <Text style={{ fontSize: 13, fontWeight: "600", color: c.textSecondary }}>Clear all</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {listEmpty ? (
        <EmptyState
          title={mineOnly && viewerAthleteId && !query.trim() ? "You have no events here" : "No matching entries"}
          body={activeFilters.length > 0 || query.trim() ? "Change the search or clear the filters to see more." : undefined}
        />
      ) : (
        <View
          onLayout={({ nativeEvent: { layout } }) => {
            listTop.setValue(layout.y)
            setListFrame({ top: layout.y, height: layout.height })
          }}
        >
          {mode === "athlete"
            ? athleteGroups.map((group) => {
                const isMe = Boolean(viewerAthleteId) && group.athleteId === viewerAthleteId
                const team = athleteTeams[group.athleteId]
                return (
                  <StickyGlassGroup
                    key={group.athleteId}
                    viewRef={groupViewRef(group.athleteId)}
                    stickyY={listStickyY}
                    gold={isMe}
                    bar={
                      <BarContent
                        left={<SummaryAvatar image={athleteImages[group.athleteId]} name={group.name} />}
                        title={<RosterNameText name={group.name} mutedColor={c.textSecondary} />}
                        adornment={team ? <TeamPill team={team} tone={teamTones[team]} /> : undefined}
                        points={totals.byAthlete.get(group.athleteId)}
                        mine={isMe}
                      />
                    }
                  >
                    {group.entries.map((entry, index) =>
                      // Nothing entered yet: just their name.
                      entry.rosterOnly ? null : (
                        <SwimRow
                          key={`${entry.athleteId}-${entry.event}-${entry.relayLetter ?? ""}-${index}`}
                          left={entry.eventNumber ? <EventBadge number={entry.eventNumber} /> : undefined}
                          title={entryTitle(entry)}
                          shown={entryDisplay(entry, "athlete", activeRound)}
                          onPress={() => setDetailEntry(entry.both ?? entry)}
                        />
                      )
                    )}
                  </StickyGlassGroup>
                )
              })
            : eventGroups.map((group) => (
                <StickyGlassGroup
                  key={group.key}
                  viewRef={groupViewRef(group.key)}
                  stickyY={listStickyY}
                  bar={
                    <BarContent
                      left={group.eventNumber ? <EventBadge number={group.eventNumber} /> : undefined}
                      title={group.title}
                      points={totals.byEvent.get(group.key)}
                    />
                  }
                >
                  {eventRowGroups(group.entries).map(({ label, entries }) => (
                    <View key={label ?? "all"}>
                      {label ? <Text style={[styles.heat, { color: c.textTertiary }]}>{label}</Text> : null}
                      {entries.map((entry, index) => {
                        const relay = entry.entryType === "relay_team"
                        const { name, preferred } = splitRosterName(entry.athleteName)
                        const team = entryTeam(entry)
                        return (
                          <SwimRow
                            key={`${group.key}-${entry.athleteId}-${index}`}
                            left={
                              relay ? undefined : (
                                <SummaryAvatar image={athleteImages[entry.athleteId]} name={entry.athleteName} />
                              )
                            }
                            title={relay ? relayDisplayName("", entry.relayLetter) : preferred ? `${name} (${preferred})` : name}
                            adornment={team ? <TeamPill team={team} tone={teamTones[team]} /> : undefined}
                            highlighted={!relay && Boolean(viewerAthleteId) && entry.athleteId === viewerAthleteId}
                            shown={entryDisplay(entry, "event", activeRound, label != null)}
                            onPress={() => setDetailEntry(entry.both ?? entry)}
                          />
                        )
                      })}
                    </View>
                  ))}
                </StickyGlassGroup>
              ))}
        </View>
      )}
      <Muted>
        {filtered.length} entr{filtered.length === 1 ? "y" : "ies"}
      </Muted>

      <SheetPresence open={detailEntry !== null}>
        {detailEntry ? (
          <SwimDetailSheet
            detail={swimDetail(detailEntry)}
            onClose={() => setDetailEntry(null)}
            onEditHeatLane={heatLanePress(detailEntry)}
          />
        ) : null}
      </SheetPresence>
      {heatLaneEditing ? (
        <HeatLaneSheet
          visible
          onClose={() => setHeatLaneEditing(null)}
          title={
            heatLaneEditing.entry.entryType === "relay_team"
              ? entryTitle(heatLaneEditing.entry)
              : `${heatLaneEditing.entry.event} · ${splitRosterName(heatLaneEditing.entry.athleteName).name}`
          }
          row={heatLaneRow(heatLaneEditing.entry)}
          slots={heatLaneEditing.slots}
          onSave={saveHeatLane}
        />
      ) : null}

      {/* Off-screen mirror captured to PNG while it's being saved — never shown in the layout. */}
      {shareRequest ? (
        <View pointerEvents="none" style={{ position: "absolute", top: 0, left: -10000 }}>
          <RosterSummaryExportCapture
            ref={exportCaptureRef}
            meetName={meetName}
            details={details}
            iconUrl={iconUrl}
            request={shareRequest}
          />
        </View>
      ) : null}
    </Section>
  )
}
