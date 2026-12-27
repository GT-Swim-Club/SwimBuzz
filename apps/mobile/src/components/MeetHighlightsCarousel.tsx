import type { ViewInstance, ScrollViewInstance } from "react-native"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  AccessibilityInfo,
  Alert,
  Pressable,
  ScrollView as RNScrollView,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native"
import * as Sharing from "expo-sharing"
import {
  formatOrdinal,
  formatPoints,
  highlightCounterList,
  highlightLists,
  isDropCounterValue,
  meetHighlightsExportRequest,
  paginateMeetHighlights,
  TEAM_SCORE_SECTIONS,
  teamPlaceLabel,
  type HighlightList,
  type HighlightListKey,
  type MeetHeaderDetails,
  type MeetHighlights,
  type RosterSummaryPdfRequest,
  type RosterSummaryPdfResult,
  type RosterSummaryPdfRow,
  type TeamScores,
  type TeamScoresSection,
} from "@swimbuzz/shared"
import {
  BottomSheet,
  Chip,
  Muted,
  Section,
  SectionHeader,
  usePalette,
  useToast,
} from "@swimbuzz/ui"
import { spacing } from "@swimbuzz/tokens"
import { HeaderMenu } from "./HeaderMenu"
import { HighlightTile, medalColor } from "./HighlightTile"
import { CAPTURE_LAYOUT_MS, rosterSummaryPdfFile, saveCaptureToPhotos } from "../lib/roster-summary-share"
import { RosterSummaryExportCapture } from "./RosterSummaryExportCapture"
import { TextToggle } from "./TextToggle"

const AUTOPLAY_MS = 6000
const TILE_GAP = spacing.xs

/** Every team's standing — women, men and combined — with our team's line in gold. */
function TeamScoresSheet({
  teamScores,
  section,
  onSectionChange,
  onClose,
}: {
  teamScores: TeamScores
  section: TeamScoresSection | null
  onSectionChange: (section: TeamScoresSection) => void
  onClose: () => void
}) {
  const c = usePalette()
  const sections = TEAM_SCORE_SECTIONS.filter((s) => teamScores[s.key].length > 0)
  const standings = section ? teamScores[section] : []
  return (
    <BottomSheet visible={section != null} scroll onClose={onClose} title="Team Scores">
      {teamScores.source === "computed" ? (
        <Muted style={{ marginBottom: spacing.sm }}>Added up from the points in the results.</Muted>
      ) : null}
      {sections.length > 1 ? (
        <View style={{ flexDirection: "row", gap: spacing.xs, marginBottom: spacing.sm }}>
          {sections.map((s) => (
            <Chip
              key={s.key}
              label={s.label}
              selected={section === s.key}
              onPress={() => onSectionChange(s.key)}
            />
          ))}
        </View>
      ) : null}
      <View>
        {standings.map((standing, i) => (
          <View
            key={`${standing.place}-${standing.team}`}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: spacing.sm,
              paddingVertical: spacing.xs,
              borderTopWidth: i === 0 ? 0 : 1,
              borderTopColor: c.borderSecondary,
            }}
          >
            <Text
              style={{
                width: 44,
                textAlign: "right",
                fontSize: 12,
                fontVariant: ["tabular-nums"],
                color: standing.ours ? c.accent : c.textTertiary,
              }}
            >
              {teamPlaceLabel(standing, standings)}
            </Text>
            <Text
              numberOfLines={1}
              style={{
                flex: 1,
                fontSize: 15,
                fontWeight: standing.ours ? "600" : "400",
                color: standing.ours ? c.accent : c.text,
              }}
            >
              {standing.team}
            </Text>
            <Text
              style={{
                fontSize: 15,
                fontWeight: standing.ours ? "600" : "400",
                fontVariant: ["tabular-nums"],
                color: standing.ours ? c.accent : c.text,
              }}
            >
              {formatPoints(standing.points)}
            </Text>
          </View>
        ))}
      </View>
    </BottomSheet>
  )
}

function ListResult({ result }: { result: RosterSummaryPdfResult }) {
  const c = usePalette()
  if (result.kind === "text") {
    return (
      <Text
        style={{
          fontSize: 15,
          fontWeight: result.strong ? "600" : "400",
          fontVariant: ["tabular-nums"],
          color: result.strong ? c.text : c.textSecondary,
        }}
      >
        {result.text}
      </Text>
    )
  }
  if (result.kind !== "done") return null
  return (
    <View style={{ flexDirection: "row", alignItems: "baseline", gap: spacing.xs }}>
      {result.delta ? (
        <Text
          style={{
            fontSize: 12,
            fontVariant: ["tabular-nums"],
            color: isDropCounterValue(result.delta) ? c.successText : c.textTertiary,
          }}
        >
          {result.delta}
        </Text>
      ) : null}
      <Text style={{ fontSize: 15, fontWeight: "600", fontVariant: ["tabular-nums"], color: c.text }}>
        {result.time ?? result.status ?? "—"}
      </Text>
    </View>
  )
}

function ListRow({ row, first }: { row: RosterSummaryPdfRow; first: boolean }) {
  const c = usePalette()
  if (row.subheading) {
    return (
      <Text
        style={{
          paddingTop: first ? 0 : spacing.sm,
          paddingBottom: spacing.xxs,
          fontSize: 11,
          fontWeight: "600",
          letterSpacing: 0.5,
          textTransform: "uppercase",
          color: c.accent,
        }}
      >
        {row.label}
      </Text>
    )
  }
  const medal = medalColor(c, row.place)
  const lead = row.place != null ? formatOrdinal(row.place) : row.eventNumber != null ? String(row.eventNumber) : null
  const secondary = { fontSize: 12, color: c.textSecondary } as const
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "flex-start",
        gap: spacing.sm,
        paddingVertical: spacing.xs,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: c.borderSecondary,
      }}
    >
      {lead ? (
        <Text
          style={{
            width: 32,
            paddingTop: 2,
            fontSize: 12,
            fontWeight: medal ? "700" : "400",
            fontVariant: ["tabular-nums"],
            color: medal ?? c.textTertiary,
          }}
        >
          {lead}
        </Text>
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: "500", color: c.text }}>
          {row.label}
        </Text>
        {row.meta ? <Text style={secondary}>{row.meta}</Text> : null}
        {row.legs?.length ? <Text style={secondary}>{row.legs.join(" · ")}</Text> : null}
        {row.cuts?.map((cut) => (
          <View key={cut.event} style={{ flexDirection: "row", alignItems: "baseline", gap: spacing.sm, marginTop: 2 }}>
            <Text numberOfLines={1} style={[secondary, { flex: 1 }]}>
              {cut.event}
            </Text>
            <Text
              style={{
                fontSize: 12,
                fontVariant: ["tabular-nums"],
                color: isDropCounterValue(cut.delta) ? c.successText : c.textTertiary,
              }}
            >
              {cut.delta}
            </Text>
            <Text style={{ fontSize: 12, fontVariant: ["tabular-nums"], color: c.text }}>
              {cut.time} <Text style={{ color: c.textTertiary }}>/ {cut.cut}</Text>
            </Text>
          </View>
        ))}
      </View>
      {row.result ? <ListResult result={row.result} /> : null}
    </View>
  )
}

/**
 * A highlight tile's list — top scorers, top performances, GTSC records or new Nationals cuts — the
 * same rows the highlights export draws, a chip for each list there is.
 */
function HighlightListsSheet({
  lists,
  list,
  visible,
  onListChange,
  onClose,
  team,
}: {
  lists: HighlightList[]
  /** The list shown — kept while the sheet slides closed. */
  list: HighlightListKey | null
  visible: boolean
  onListChange: (list: HighlightListKey) => void
  onClose: () => void
  /** The team whose lists these are ("Gold"), at a meet split by team. */
  team?: string
}) {
  const shown = lists.find((l) => l.key === list) ?? lists[0]
  return (
    <BottomSheet
      visible={visible}
      scroll
      onClose={onClose}
      title={shown?.title && team ? `${team} · ${shown.title}` : shown?.title}
    >
      {lists.length > 1 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs, marginBottom: spacing.sm }}>
          {lists.map((l) => (
            <Chip key={l.key} label={l.tab} selected={shown?.key === l.key} onPress={() => onListChange(l.key)} />
          ))}
        </View>
      ) : null}
      <View>
        {(shown?.rows ?? []).map((row, i) => (
          <ListRow key={`${i}-${row.label}`} row={row} first={i === 0} />
        ))}
      </View>
    </BottomSheet>
  )
}

/**
 * The highlights card's share menu, like the roster summary's: Save to Photos (the one-page
 * highlights image) and Share PDF (the same page, laid out by the API).
 */
function useHighlightsShare(meetId: string, meetName: string, highlights: MeetHighlights) {
  const { showToast } = useToast()
  const [busy, setBusy] = useState<"photos" | "pdf" | null>(null)
  // The highlights being saved as an image, laid out off-screen just long enough to capture them.
  const [request, setRequest] = useState<RosterSummaryPdfRequest | null>(null)
  const captureRef = useRef<ViewInstance>(null)

  async function saveToPhotos() {
    setRequest(meetHighlightsExportRequest(highlights))
    setBusy("photos")
    try {
      await new Promise((resolve) => setTimeout(resolve, CAPTURE_LAYOUT_MS))
      if (!(await saveCaptureToPhotos(captureRef))) {
        Alert.alert("Permission needed", "Allow photo access in Settings to save highlights images.")
        return
      }
      showToast("Saved to Photos")
    } catch (err) {
      Alert.alert("Could not save image", err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setBusy(null)
      setRequest(null)
    }
  }

  async function sharePdf() {
    setBusy("pdf")
    try {
      const file = await rosterSummaryPdfFile(meetId, meetName, meetHighlightsExportRequest(highlights))
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert("Sharing unavailable", "This device can't open the share sheet.")
        return
      }
      await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf" })
    } catch (err) {
      Alert.alert("Could not share PDF", err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setBusy(null)
    }
  }

  return { busy, request, captureRef, saveToPhotos, sharePdf }
}

/**
 * The meet's highlights, a page at a time like the web's: team scores (tap for every team's
 * standing), top scorers, then result stats (top scorers, wins, podiums, GTSC records and new cuts
 * open their lists). Swipe between pages; they advance on their own until someone swipes, taps or
 * shares, and never while a sheet is open.
 */
export function MeetHighlightsCarousel({
  highlights,
  meetId,
  meetName,
  details,
  iconUrl,
}: {
  highlights: MeetHighlights
  /** The meet, for the one-page highlights export (Save to Photos, Share PDF). */
  meetId: string
  meetName: string
  details: MeetHeaderDetails
  iconUrl: string | null
}) {
  const c = usePalette()
  const share = useHighlightsShare(meetId, meetName, highlights)
  // At a meet split by team (an intrasquad), one team's at a time.
  const teams = (highlights.teams ?? []).map((t) => t.team)
  const [team, setTeam] = useState(teams[0])
  const pages = useMemo(() => paginateMeetHighlights(highlights, team), [highlights, team])
  const teamScores = highlights.teamScores ?? null
  /** The lists a page's tiles open: its team's, or the meet's. */
  const listsFor = (team: string | undefined) =>
    highlightLists(highlights.teams?.find((t) => t.team === team) ?? highlights)
  // The team whose lists the list sheet shows.
  const [listTeam, setListTeam] = useState<string | undefined>(undefined)
  const lists = listsFor(listTeam)
  const scrollRef = useRef<ScrollViewInstance>(null)
  // Where a dot or autoplay is scrolling to: the dots hold on it rather than stepping back through
  // every page a wrap-around passes. A finger on the carousel hands control back to the swipe.
  const targetRef = useRef<number | null>(null)
  const [width, setWidth] = useState(0)
  const [index, setIndex] = useState(0)
  const [reduced, setReduced] = useState(false)
  const [scoresSection, setScoresSection] = useState<TeamScoresSection | null>(null)
  const [openList, setOpenList] = useState<HighlightListKey | null>(null)
  const [listVisible, setListVisible] = useState(false)
  // Any swipe, dot, tile tap or share stops autoplay for good.
  const [stopped, setStopped] = useState(false)
  const pageCount = pages.length
  const paused = stopped || scoresSection != null || listVisible

  useEffect(() => {
    let mounted = true
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => mounted && setReduced(on))
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced)
    return () => {
      mounted = false
      sub.remove()
    }
  }, [])

  const go = useCallback(
    (next: number) => {
      if (!width || pageCount === 0) return
      const target = (next + pageCount) % pageCount
      targetRef.current = target
      scrollRef.current?.scrollTo({ x: target * width, animated: !reduced })
      setIndex(target)
    },
    [width, pageCount, reduced]
  )

  useEffect(() => {
    if (pageCount <= 1 || !width || paused) return
    const timer = setInterval(() => go(index + 1), AUTOPLAY_MS)
    return () => clearInterval(timer)
  }, [go, index, pageCount, width, paused])

  if (pageCount === 0) return null

  const pageAt = (x: number) => Math.min(pageCount - 1, Math.max(0, Math.round(x / width)))
  const switchTeam = (next: string) => {
    // Stays on the same page of the other team's, or their last.
    const last = paginateMeetHighlights(highlights, next).length - 1
    setStopped(true)
    targetRef.current = null
    setTeam(next)
    if (index > last) {
      scrollRef.current?.scrollTo({ x: last * width, animated: false })
      setIndex(last)
    }
  }

  // The dots follow a swipe live: the page more than half in view is the current one.
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!width) return
    const x = e.nativeEvent.contentOffset.x
    const target = targetRef.current
    if (target != null) {
      // A programmatic scroll (which may not report a momentum end) holds until it arrives.
      if (Math.abs(x - target * width) < 1) targetRef.current = null
      return
    }
    setIndex(pageAt(x))
  }
  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    targetRef.current = null
    if (width) setIndex(pageAt(e.nativeEvent.contentOffset.x))
  }

  const dots =
    pageCount > 1 ? (
      <View style={{ flexDirection: "row", gap: 5 }}>
        {pages.map((_, i) => (
          <Pressable
            key={i}
            onPress={() => {
              setStopped(true)
              go(i)
            }}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`Show highlights ${i + 1} of ${pageCount}`}
          >
            <View
              style={{
                width: 6,
                height: 6,
                borderRadius: 3,
                backgroundColor: i === index ? c.accent : c.fill,
              }}
            />
          </Pressable>
        ))}
      </View>
    ) : null

  return (
    <Section style={{ marginBottom: 0 }}>
      <SectionHeader
        title="Highlights"
        right={
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
            {teams.length > 1 ? (
              <TextToggle
                options={teams.map((name) => ({ value: name, label: name }))}
                value={team}
                onChange={switchTeam}
                // Every option is as wide as the longest name.
                style={{
                  alignSelf: "center",
                  height: 34,
                  width: Math.min(200, teams.length * (Math.max(...teams.map((name) => name.length)) * 8 + 24)),
                }}
              />
            ) : (
              dots
            )}
            <HeaderMenu
              icon="share"
              label="Share highlights"
              busy={share.busy !== null}
              sections={[
                {
                  items: [
                    {
                      label: "Save to Photos",
                      symbol: "photo",
                      disabled: share.busy !== null,
                      onPress: () => {
                        setStopped(true)
                        void share.saveToPhotos()
                      },
                    },
                    {
                      label: "Share PDF",
                      symbol: "square.and.arrow.up",
                      disabled: share.busy !== null,
                      onPress: () => {
                        setStopped(true)
                        void share.sharePdf()
                      },
                    },
                  ],
                },
              ]}
            />
          </View>
        }
      />
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        <RNScrollView
          ref={scrollRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onScrollBeginDrag={() => {
            targetRef.current = null
            setStopped(true)
          }}
          onScroll={onScroll}
          scrollEventThrottle={16}
          onMomentumScrollEnd={onScrollEnd}
        >
          {width
            ? pages.map((page, i) => (
                <View
                  key={i}
                  accessibilityElementsHidden={i !== index}
                  importantForAccessibility={i === index ? "auto" : "no-hide-descendants"}
                  style={{ width, flexDirection: "row", gap: TILE_GAP }}
                >
                  {page.counters.map((counter) => {
                    const section =
                      page.kind === "teamScores"
                        ? counter.section ?? TEAM_SCORE_SECTIONS.find((s) => s.label === counter.label)?.key
                        : undefined
                    const listKey = highlightCounterList(counter)
                    const list = listKey ? listsFor(page.team).find((l) => l.key === listKey) : undefined
                    const open =
                      teamScores && section
                        ? {
                            label: `${page.team ? `${page.team} ` : ""}${counter.label} team scores: ${counter.value}, ${counter.hint ?? ""}`,
                            run: () => setScoresSection(section),
                          }
                        : list
                          ? {
                              label: `${page.team ? `${page.team} ` : ""}${counter.label}: ${counter.value}. Show ${list.title}`,
                              run: () => {
                                setListTeam(page.team)
                                setOpenList(list.key)
                                setListVisible(true)
                              },
                            }
                          : null
                    return open ? (
                      <Pressable
                        key={counter.label}
                        onPress={() => {
                          setStopped(true)
                          open.run()
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={open.label}
                        style={({ pressed }) => ({ flex: 1, minWidth: 0, opacity: pressed ? 0.7 : 1 })}
                      >
                        <HighlightTile counter={counter} medalPlaces clear />
                      </Pressable>
                    ) : (
                      <HighlightTile key={counter.label} counter={counter} medalPlaces clear />
                    )
                  })}
                </View>
              ))
            : null}
        </RNScrollView>
      </View>
      {/* The toggle takes their place in the heading. */}
      {teams.length > 1 && dots ? <View style={{ alignItems: "center", marginTop: spacing.sm }}>{dots}</View> : null}
      {teamScores ? (
        <TeamScoresSheet
          teamScores={teamScores}
          section={scoresSection}
          onSectionChange={setScoresSection}
          onClose={() => setScoresSection(null)}
        />
      ) : null}
      {lists.length > 0 ? (
        <HighlightListsSheet
          lists={lists}
          list={openList}
          visible={listVisible}
          onListChange={setOpenList}
          onClose={() => setListVisible(false)}
          team={listTeam}
        />
      ) : null}
      {/* Off-screen mirror captured to PNG while it's being saved — never shown in the layout. */}
      {share.request ? (
        <View pointerEvents="none" style={{ position: "absolute", top: 0, left: -10000 }}>
          <RosterSummaryExportCapture
            ref={share.captureRef}
            meetName={meetName}
            details={details}
            iconUrl={iconUrl}
            request={share.request}
          />
        </View>
      ) : null}
    </Section>
  )
}
