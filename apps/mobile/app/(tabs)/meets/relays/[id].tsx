import type { ViewInstance } from "react-native"
import { useMemo, useRef, useState, type RefObject } from "react"
import { Alert, Pressable, StyleSheet, Text, View } from "react-native"
import { useLocalSearchParams, useRouter } from "expo-router"
import { useQuery } from "@tanstack/react-query"
import * as Clipboard from "expo-clipboard"
import * as MediaLibrary from "expo-media-library"
import * as Sharing from "expo-sharing"
import { File, Paths } from "expo-file-system"
import { captureRef } from "react-native-view-shot"
import {
  DEFAULT_TIME_ZONE,
  groupRelayLineups,
  meetHeaderDetails,
  relayLineupHasAthlete,
  relayLineupRoundLabel,
  relayShareEventKey,
  relayShareEvents,
  relayShareFilename,
  relayShareText,
  type RelayLineup,
} from "@swimbuzz/shared"
import {
  Button,
  EmptyState,
  ErrorBlock,
  Muted,
  Screen,
  SheetPresence,
  usePalette,
  useToast,
} from "@swimbuzz/ui"
import { radii, spacing, type ColorPalette } from "@swimbuzz/tokens"
import { api, fetchWithAuth } from "../../../../src/lib/api"
import { AnimatedScrollView, CollapsingTabHeader, useCollapsingHeader } from "../../../../src/components/CollapsingTabHeader"
import { useTabBarScrollPadding } from "../../../../src/lib/tab-bar"
import { isExternalUrl } from "../../../../src/lib/href"
import { HeaderMenu } from "../../../../src/components/HeaderMenu"
import { PageSkeleton } from "../../../../src/components/ListSkeletons"
import { PageTitle } from "../../../../src/components/PageHeader"
import { GroupLabel } from "../../../../src/components/Panel"
import { RelayBuilderSheet } from "../../../../src/components/meet/RelayBuilderSheet"
import { RelaysExportCapture } from "../../../../src/components/RelaysExportCapture"
import { RelayPngPickerSheet } from "../../../../src/components/RelayPngPickerSheet"

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null
}

export default function MeetRelaysScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const tabBarPad = useTabBarScrollPadding()
  const collapse = useCollapsingHeader()
  const pageHeader = <CollapsingTabHeader title="Relays" header={collapse.header} back={{ fallbackHref: "/meets" }} />
  const [builderOpen, setBuilderOpen] = useState(false)
  const [removingKey, setRemovingKey] = useState<string | null>(null)

  // Same query key as the meet screen, so opening Relays from there is instant.
  const { data: meet, isPending, error, refetch } = useQuery({
    queryKey: ["meet", id] as const,
    queryFn: () => api.getMeet(id as string),
    enabled: Boolean(id),
  })

  const viewer = asRecord(meet?.viewer)
  const isStaff = Boolean(viewer?.isStaff)
  const viewerAthleteId = viewer?.athleteId ? String(viewer.athleteId) : null
  const lineups = useMemo(
    () => (Array.isArray(meet?.relayLineups) ? (meet.relayLineups as RelayLineup[]) : []),
    [meet]
  )
  const groups = useMemo(() => groupRelayLineups(lineups), [lineups])
  const shareEvents = useMemo(() => relayShareEvents(groups), [groups])
  // Events picked for "Save PNG of…"; null while that picker is closed.
  const [pngPicks, setPngPicks] = useState<Set<string> | null>(null)
  const pickedShareEvents = useMemo(
    () => shareEvents.filter((event) => pngPicks?.has(relayShareEventKey(event))),
    [shareEvents, pngPicks]
  )
  const meetName = typeof meet?.name === "string" ? meet.name : "Meet"
  const iconUrl =
    typeof meet?.iconUrl === "string" && isExternalUrl(meet.iconUrl) ? meet.iconUrl.trim() : null
  const headerDetails = useMemo(
    () =>
      meetHeaderDetails({
        location: meet?.location ? String(meet.location) : null,
        school: meet?.school ? String(meet.school) : null,
        startsAt: String(meet?.startsAt ?? ""),
        endsAt: meet?.endsAt ? String(meet.endsAt) : null,
        timeZone: typeof meet?.timeZone === "string" && meet.timeZone ? meet.timeZone : DEFAULT_TIME_ZONE,
        unofficial: meet?.unofficial === true,
      }),
    [meet]
  )

  const { showToast } = useToast()
  const [shareBusy, setShareBusy] = useState<"photos" | "pdf" | null>(null)
  const exportCaptureRef = useRef<ViewInstance>(null)
  const pickedCaptureRef = useRef<ViewInstance>(null)

  async function copyText() {
    try {
      await Clipboard.setStringAsync(relayShareText({ meetName, details: headerDetails, events: shareEvents }))
      showToast("Copied")
    } catch (err) {
      Alert.alert("Could not copy text", err instanceof Error ? err.message : "Something went wrong")
    }
  }

  /** Capture `target` to Photos, then `close` the sheet it was saved from, if any. */
  async function saveToPhotos(target: RefObject<ViewInstance | null>, close?: () => void) {
    if (!target.current) return
    setShareBusy("photos")
    try {
      const permission = await MediaLibrary.requestPermissionsAsync(true)
      if (!permission.granted) {
        Alert.alert("Permission needed", "Allow photo access in Settings to save relay images.")
        return
      }
      const uri = await captureRef(target, { format: "png", quality: 1, result: "tmpfile" })
      await MediaLibrary.saveToLibraryAsync(uri)
      close?.()
      showToast("Saved to Photos")
    } catch (err) {
      Alert.alert("Could not save image", err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setShareBusy(null)
    }
  }

  async function sharePdf() {
    if (!id) return
    setShareBusy("pdf")
    try {
      const res = await fetchWithAuth(`/api/meets/${encodeURIComponent(id)}/relays/pdf`)
      if (!res.ok) throw new Error("Could not create PDF")
      const bytes = new Uint8Array(await res.arrayBuffer())
      const file = new File(Paths.cache, relayShareFilename(meetName, "pdf"))
      if (file.exists) file.delete()
      await file.write(bytes)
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

  async function removeRelay(relay: RelayLineup) {
    if (!id) return
    setRemovingKey(relay.key)
    try {
      await api.deleteRelayTeam(id, {
        event: relay.event,
        relayLetter: relay.letter,
        relayRound: relay.round,
        gender: relay.gender,
      })
      await refetch()
    } catch (err) {
      Alert.alert(
        "Could not remove relay",
        err instanceof Error ? err.message : "Something went wrong"
      )
    } finally {
      setRemovingKey(null)
    }
  }

  function confirmRemove(relay: RelayLineup) {
    Alert.alert("Remove relay?", `Remove the ${relay.event} ${relay.letter} relay from the team summary.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => void removeRelay(relay) },
    ])
  }

  if (isPending) {
    return (
      <Screen style={{ paddingTop: spacing.md + collapse.progressViewOffset }}>
        <PageSkeleton label="Loading relays" />
        {pageHeader}
      </Screen>
    )
  }

  return (
    <Screen style={{ paddingTop: 0 }}>
      <AnimatedScrollView {...collapse.scrollProps} contentContainerStyle={{ paddingBottom: tabBarPad, paddingTop: collapse.paddingTop }}>
        <View style={styles.titleRow}>
          <View style={{ flex: 1 }}>
            <PageTitle>{meetName}</PageTitle>
          </View>
        </View>
        {isStaff ? (
          <View style={styles.builder}>
            <Button label="Relay builder" onPress={() => setBuilderOpen(true)} />
          </View>
        ) : null}

        {error ? (
          <ErrorBlock message={error instanceof Error ? error.message : "Failed to load relays"} />
        ) : null}

        {groups.length === 0 ? (
          <EmptyState title="No relays yet" body="Relays added to the team summary show up here." />
        ) : (
          groups.map((group) => (
            <View key={group.gender || "other"} style={styles.genderGroup}>
              <GroupLabel>{group.label}</GroupLabel>
              {group.events.map((eventGroup) => (
                <View key={`${eventGroup.eventNumber}-${eventGroup.event}`} style={styles.eventGroup}>
                  <Text style={styles.eventTitle}>
                    {eventGroup.eventNumber > 0 ? (
                      <Text style={styles.eventNumber}>{`#${eventGroup.eventNumber}  `}</Text>
                    ) : null}
                    {eventGroup.event}
                  </Text>
                  {eventGroup.relays.map((relay) => {
                    const mine = relayLineupHasAthlete(relay, viewerAthleteId)
                    const roundLabel = relayLineupRoundLabel(relay.round)
                    const time = relay.resultTime ?? relay.seedTime
                    // A seed time (no result yet) is set lighter than a result time.
                    const isSeed = !relay.resultTime
                    return (
                      <View key={relay.key} style={[styles.card, mine && styles.cardMine]}>
                        <View style={styles.cardHeader}>
                          <View style={styles.cardHeaderLeft}>
                            <Text style={styles.cardTitle}>{`${relay.letter} Relay`}</Text>
                            {roundLabel ? <Text style={styles.pill}>{roundLabel}</Text> : null}
                            {mine ? (
                              <Text style={[styles.pill, styles.pillMine]}>Your relay</Text>
                            ) : null}
                          </View>
                          {time ? (
                            <Text style={[styles.time, isSeed && styles.timeSeed]}>{time}</Text>
                          ) : null}
                        </View>
                        {relay.legs.length > 0 ? (
                          relay.legs.map((leg) => {
                            const isViewer =
                              Boolean(viewerAthleteId) && leg.athleteId === viewerAthleteId
                            const slug = leg.athleteSlug
                            return (
                              <Pressable
                                key={leg.leg}
                                disabled={!slug}
                                accessibilityRole={slug ? "button" : undefined}
                                accessibilityLabel={slug ? `View ${leg.name}'s profile` : undefined}
                                onPress={() => slug && router.push(`/roster/${slug}`)}
                                style={({ pressed }) => [
                                  styles.legRow,
                                  pressed && slug ? styles.legRowPressed : null,
                                ]}
                              >
                                <View style={styles.legBadge}>
                                  <Text style={styles.legBadgeText}>{leg.leg}</Text>
                                </View>
                                <Text
                                  numberOfLines={1}
                                  style={[
                                    styles.legName,
                                    !slug && styles.legNameMuted,
                                    isViewer && styles.legNameMine,
                                  ]}
                                >
                                  {leg.name}
                                </Text>
                                {leg.stroke ? <Text style={styles.legStroke}>{leg.stroke}</Text> : null}
                              </Pressable>
                            )
                          })
                        ) : (
                          <Muted style={styles.noLineup}>Lineup not set yet</Muted>
                        )}
                        {isStaff && relay.manual ? (
                          <View style={styles.cardFooter}>
                            <Button
                              label="Remove"
                              variant="danger"
                              loading={removingKey === relay.key}
                              disabled={removingKey !== null && removingKey !== relay.key}
                              onPress={() => confirmRemove(relay)}
                            />
                          </View>
                        ) : null}
                      </View>
                    )
                  })}
                </View>
              ))}
            </View>
          ))
        )}
      </AnimatedScrollView>
      <CollapsingTabHeader
        title="Relays"
        header={collapse.header}
        back={{ fallbackHref: "/meets" }}
        rightAction={
          shareEvents.length > 0 ? (
            <HeaderMenu
              icon="share"
              label="Share relays"
              busy={shareBusy !== null}
              sections={[
                {
                  items: [
                    { label: "Copy as text", symbol: "doc.on.doc", onPress: () => void copyText() },
                    {
                      label: "Save to Photos",
                      symbol: "photo",
                      disabled: shareBusy !== null,
                      onPress: () => void saveToPhotos(exportCaptureRef),
                    },
                    ...(shareEvents.length > 1
                      ? [
                          {
                            label: "Save PNG of…",
                            symbol: "checklist",
                            disabled: shareBusy !== null,
                            onPress: () => setPngPicks(new Set(shareEvents.map(relayShareEventKey))),
                          },
                        ]
                      : []),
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
          ) : undefined
        }
      />

      {/* Off-screen mirror captured to PNG — never shown in the layout. */}
      <View pointerEvents="none" style={{ position: "absolute", top: 0, left: -10000 }}>
        <RelaysExportCapture
          ref={exportCaptureRef}
          meetName={meetName}
          details={headerDetails}
          iconUrl={iconUrl}
          events={shareEvents}
        />
        {pngPicks ? (
          // Keyed by the picks so every change lays the image out (and measures it) afresh.
          <RelaysExportCapture
            key={pickedShareEvents.map(relayShareEventKey).join("|")}
            ref={pickedCaptureRef}
            meetName={meetName}
            details={headerDetails}
            iconUrl={iconUrl}
            events={pickedShareEvents}
          />
        ) : null}
      </View>

      <RelayPngPickerSheet
        visible={pngPicks != null}
        onClose={() => setPngPicks(null)}
        events={shareEvents}
        picked={pngPicks ?? new Set()}
        onPickedChange={setPngPicks}
        saving={shareBusy === "photos"}
        onSave={() => void saveToPhotos(pickedCaptureRef, () => setPngPicks(null))}
      />
      <SheetPresence open={isStaff && builderOpen}>
        <RelayBuilderSheet
          meetId={id}
          course={meet?.course ? String(meet.course) : "SCY"}
          onClose={() => setBuilderOpen(false)}
          onSaved={() => refetch()}
        />
      </SheetPresence>
    </Screen>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    titleRow: { alignItems: "center", flexDirection: "row", gap: spacing.sm, marginBottom: spacing.lg, marginTop: spacing.xs },
    builder: { marginBottom: spacing.lg },
    genderGroup: { marginBottom: spacing.lg },
    eventGroup: { marginBottom: spacing.md, gap: spacing.xs },
    eventTitle: { color: c.text, fontSize: 15, fontWeight: "600" },
    eventNumber: { color: c.textSecondary, fontWeight: "500" },
    card: {
      backgroundColor: c.bgContainer,
      borderColor: c.borderSecondary,
      borderRadius: 14,
      borderWidth: 1,
      overflow: "hidden",
    },
    cardMine: { borderColor: c.primary },
    cardHeader: {
      alignItems: "center",
      borderBottomColor: c.borderSecondary,
      borderBottomWidth: StyleSheet.hairlineWidth,
      flexDirection: "row",
      justifyContent: "space-between",
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    cardHeaderLeft: { alignItems: "center", flexDirection: "row", flexShrink: 1, flexWrap: "wrap", gap: spacing.xs },
    cardTitle: { color: c.text, fontSize: 16, fontWeight: "600" },
    pill: {
      borderColor: c.border,
      borderRadius: 999,
      borderWidth: 1,
      color: c.textSecondary,
      fontSize: 11,
      fontWeight: "600",
      overflow: "hidden",
      paddingHorizontal: spacing.xs,
      paddingVertical: 2,
    },
    pillMine: { backgroundColor: c.primaryBg, borderColor: c.primaryBorder, color: c.accent },
    time: { color: c.text, fontSize: 14, fontVariant: ["tabular-nums"], fontWeight: "600" },
    timeSeed: { color: c.textSecondary, fontWeight: "400" },
    legRow: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    legRowPressed: { backgroundColor: c.bgHover },
    legBadge: {
      alignItems: "center",
      backgroundColor: c.primaryBg,
      borderColor: c.primaryBorder,
      borderRadius: radii.xs,
      borderWidth: 1,
      height: 24,
      justifyContent: "center",
      width: 24,
    },
    legBadgeText: { color: c.accent, fontSize: 12, fontWeight: "600" },
    legName: { color: c.text, flex: 1, fontSize: 14, fontWeight: "500" },
    legNameMuted: { color: c.textSecondary },
    legNameMine: { color: c.accent, fontWeight: "700" },
    legStroke: { color: c.textSecondary, fontSize: 12 },
    noLineup: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
    cardFooter: {
      borderTopColor: c.borderSecondary,
      borderTopWidth: StyleSheet.hairlineWidth,
      padding: spacing.sm,
    },
  })
}
