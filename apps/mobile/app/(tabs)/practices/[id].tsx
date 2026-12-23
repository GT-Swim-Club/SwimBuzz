import type { TextInputInstance, ViewInstance } from "react-native"
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native"
import { useLocalSearchParams, useRouter } from "expo-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import * as Clipboard from "expo-clipboard"
import * as MediaLibrary from "expo-media-library"
import * as Sharing from "expo-sharing"
import { File, Paths } from "expo-file-system"
import { captureRef } from "react-native-view-shot"
import {
  DEFAULT_TIME_ZONE,
  PRIVATE_PRACTICES_ENABLED,
  formatDateTime,
  formatFullDate,
  formatPracticeDistance,
  groupPracticeSetsIntoRows,
  isHtmlEmpty,
  isStaffRole,
  practiceShareFilename,
  practiceShareText,
  practiceShareUrl,
  zonedDayKey,
  type PracticeShareInput,
  type PracticeShareSet,
  type StaffTitle,
} from "@swimbuzz/shared"
import { ErrorBlock, Screen, Skeleton, goldButton, usePalette, useToast } from "@swimbuzz/ui"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { api, API_URL, WEB_URL, getAccessToken } from "../../../src/lib/api"
import { AnimatedScrollView, CollapsingTabHeader, useCollapsingHeader } from "../../../src/components/CollapsingTabHeader"
import { useTabBarScrollPadding } from "../../../src/lib/tab-bar"
import { useThemePreference } from "../../../src/lib/theme"
import { FormattedText } from "../../../src/components/FormattedText"
import { Icon } from "../../../src/components/Icon"
import { PracticeExportCapture } from "../../../src/components/PracticeExportCapture"
import { RelativeDateText } from "../../../src/components/RelativeDateText"
import { ZonedTimeText } from "../../../src/components/ZonedTimeText"
import { StaffBadge } from "../../../src/components/StaffBadge"
import { usePracticeActions } from "../../../src/lib/item-actions"
import { HeaderMenu, type MenuSection } from "../../../src/components/HeaderMenu"
import { ToolbarButton } from "../../../src/components/TabToolbar"
import { formToBody, practiceToForm } from "../../../src/components/practices/editor/practice-form"
import { useAuth } from "../../../src/lib/auth"

type PracticeSet = {
  id: string
  order: number
  title?: string | null
  content: string
  distance?: number | null
  startsNewRow?: boolean
}

type PracticeComment = {
  id: string
  authorId?: string | null
  authorName?: string
  authorStaffTitle?: StaffTitle | null
  body?: string
  createdAt?: string
  editedAt?: string | null
  parentId?: string | null
}

/**
 * A practice, laid out like web's PracticeDetail on a phone: title, when/where and chips, the focus,
 * the sets in their rows, then the comment thread with a composer. Edit and a ⋯ menu (Attendance,
 * Share, Publish, Duplicate, Save a copy, Trash) sit in the top bar.
 * Editing happens in the full-screen editor (/practice-editor), under web's edit lock.
 */
export default function PracticeDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const { user } = useAuth()
  const tabBarPad = useTabBarScrollPadding()
  const collapse = useCollapsingHeader({ largeTitle: true })
  const pageHeader = <CollapsingTabHeader title="" header={collapse.header} back={{ fallbackHref: "/practices" }} />
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const { colorScheme } = useThemePreference()
  const isStaff = !!user && isStaffRole(user.role)
  const [commentBody, setCommentBody] = useState("")
  const [replyTo, setReplyTo] = useState<PracticeComment | null>(null)
  const [editingComment, setEditingComment] = useState<PracticeComment | null>(null)
  const [posting, setPosting] = useState(false)
  const [busy, setBusy] = useState<"publish" | "copy" | "delete" | null>(null)
  const actions = usePracticeActions()
  const [shareBusy, setShareBusy] = useState<"pdf" | "png" | "photos" | null>(null)
  const exportCaptureRef = useRef<ViewInstance>(null)
  const commentInputRef = useRef<TextInputInstance>(null)

  const { showToast } = useToast()
  const queryClient = useQueryClient()
  const practiceQueryKey = ["practice", id] as const

  const {
    data: practice,
    isPending,
    error,
    refetch,
  } = useQuery({
    queryKey: practiceQueryKey,
    queryFn: () => api.getPractice(id as string),
    enabled: Boolean(id),
  })
  const load = refetch

  // Opened by slug (a notification or shared link): switch to the id, which every save,
  // comment and delete below is keyed on.
  const loadedId = typeof practice?.id === "string" ? practice.id : null
  useEffect(() => {
    if (loadedId && id && loadedId !== id) router.setParams({ id: loadedId })
  }, [loadedId, id, router])

  const isPrivate = practice?.visibility === "PRIVATE"
  const canEdit = practice ? (isPrivate ? !!user && practice.ownerId === user.id : isStaff) : false

  // Like web: editors see when someone else is editing (the editor then offers Take over).
  const { data: editLock } = useQuery({
    queryKey: ["practice-lock", loadedId],
    queryFn: () => api.getPracticeLock(loadedId as string),
    enabled: Boolean(loadedId && canEdit),
    refetchInterval: 8000,
  })
  const lockedByOther = Boolean(editLock?.locked && !editLock.lockedByMe)

  /** Apply an optimistic patch to the cached practice, returning a rollback. */
  function patchPracticeOptimistically(
    patch: (old: Record<string, unknown>) => Record<string, unknown>
  ) {
    const previous = queryClient.getQueryData(practiceQueryKey)
    queryClient.setQueryData(practiceQueryKey, (old: Record<string, unknown> | undefined) =>
      old ? patch(old) : old
    )
    return () => queryClient.setQueryData(practiceQueryKey, previous)
  }

  if (!id) {
    return (
      <Screen style={{ paddingTop: spacing.md + collapse.progressViewOffset }}>
        <ErrorBlock message="Not found" />
        {pageHeader}
      </Screen>
    )
  }

  if (isPending) {
    return (
      <Screen style={{ paddingTop: spacing.md + collapse.progressViewOffset }}>
        <PracticeDetailSkeleton styles={styles} />
        {pageHeader}
      </Screen>
    )
  }

  if (!practice) {
    return (
      <Screen style={{ paddingTop: spacing.md + collapse.progressViewOffset }}>
        <ErrorBlock
          message={error instanceof Error ? error.message : "Failed to load practice"}
        />
        {pageHeader}
      </Screen>
    )
  }

  const sets = ((Array.isArray(practice.sets) ? practice.sets : []) as PracticeSet[])
    .slice()
    .sort((a, b) => a.order - b.order)
  const comments = (
    Array.isArray(practice.comments) ? practice.comments : []
  ) as PracticeComment[]
  const shareSets: PracticeShareSet[] = sets.map((s) => ({
    title: s.title ?? null,
    content: s.content,
    distance: s.distance ?? null,
    startsNewRow: s.startsNewRow,
  }))
  const totalDistance = sets.reduce((sum, s) => sum + (s.distance ?? 0), 0)
  // Named separately from `practice` so the nested functions below (which TS
  // treats as their own closures) keep the non-null narrowing this scope
  // already has, instead of re-flagging `practice` as possibly null.
  const currentPractice = practice
  const published = Boolean(practice.published)
  const timeZone = String(practice.timeZone ?? DEFAULT_TIME_ZONE)
  const course = String(practice.course ?? "SCY")
  const tags = Array.isArray(practice.tags) ? (practice.tags as string[]) : []
  const practiceKey = loadedId ?? id

  function shareInput(): PracticeShareInput {
    return {
      title: String(currentPractice.title ?? "Practice"),
      startsAt: String(currentPractice.startsAt ?? new Date().toISOString()),
      endsAt: String(currentPractice.endsAt ?? currentPractice.startsAt ?? new Date().toISOString()),
      timeZone: String(currentPractice.timeZone ?? DEFAULT_TIME_ZONE),
      location: String(currentPractice.location ?? ""),
      course: String(currentPractice.course ?? "SCY"),
      focus: currentPractice.focus ? String(currentPractice.focus) : null,
      tags: Array.isArray(currentPractice.tags) ? (currentPractice.tags as string[]) : [],
      sets: shareSets,
      totalDistance,
    }
  }

  function shareLink(): string {
    const slug =
      typeof currentPractice.slug === "string" && currentPractice.slug ? currentPractice.slug : id
    return practiceShareUrl(WEB_URL, String(slug))
  }

  async function copyShareLink() {
    await Clipboard.setStringAsync(shareLink())
    showToast("Copied link")
  }

  async function copyShareText() {
    await Clipboard.setStringAsync(practiceShareText(shareInput()))
    showToast("Copied")
  }

  /** Captures the off-screen PracticeExportCapture mirror to a temp PNG file. */
  async function capturePracticePng(): Promise<string> {
    if (!exportCaptureRef.current) throw new Error("Could not create image")
    return captureRef(exportCaptureRef, { format: "png", quality: 1, result: "tmpfile" })
  }

  async function sharePdf() {
    if (!id) return
    setShareBusy("pdf")
    try {
      const token = await getAccessToken()
      const res = await fetch(`${API_URL}/api/practices/${id}/pdf`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      })
      if (!res.ok) throw new Error("Could not create PDF")
      const bytes = new Uint8Array(await res.arrayBuffer())
      const filename = practiceShareFilename(
        String(currentPractice.title ?? ""),
        currentPractice.startsAt
          ? zonedDayKey(String(currentPractice.startsAt), String(currentPractice.timeZone ?? DEFAULT_TIME_ZONE))
          : null,
        "pdf"
      )
      const file = new File(Paths.cache, filename)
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

  async function sharePng() {
    setShareBusy("png")
    try {
      const uri = await capturePracticePng()
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert("Sharing unavailable", "This device can't open the share sheet.")
        return
      }
      await Sharing.shareAsync(uri, { mimeType: "image/png", UTI: "public.png" })
    } catch (err) {
      Alert.alert("Could not share image", err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setShareBusy(null)
    }
  }

  async function saveToPhotos() {
    setShareBusy("photos")
    try {
      const permission = await MediaLibrary.requestPermissionsAsync(true)
      if (!permission.granted) {
        Alert.alert("Permission needed", "Allow photo access in Settings to save practice images.")
        return
      }
      const uri = await capturePracticePng()
      await MediaLibrary.saveToLibraryAsync(uri)
      showToast("Saved to Photos")
    } catch (err) {
      Alert.alert("Could not save image", err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setShareBusy(null)
    }
  }

  function startEdit(comment: PracticeComment) {
    setReplyTo(null)
    setEditingComment(comment)
    setCommentBody(comment.body ?? "")
  }

  function cancelCommentForm() {
    setReplyTo(null)
    setEditingComment(null)
    setCommentBody("")
  }

  async function submitComment() {
    if (!id) return
    const body = commentBody.trim()
    if (!body) {
      Alert.alert("Comment required", "Write a comment before posting.")
      return
    }
    setPosting(true)

    const rollback = editingComment
      ? patchPracticeOptimistically((old) => ({
          ...old,
          comments: (Array.isArray(old.comments) ? old.comments : []).map(
            (c: PracticeComment) =>
              c.id === editingComment.id
                ? { ...c, body, editedAt: new Date().toISOString() }
                : c
          ),
        }))
      : patchPracticeOptimistically((old) => {
          const optimisticComment: PracticeComment = {
            id: `optimistic-${Date.now()}`,
            authorId: user?.id ?? null,
            authorName: user?.name ?? "You",
            authorStaffTitle: user?.staffTitle ?? null,
            body,
            parentId: replyTo?.parentId ?? replyTo?.id ?? null,
            createdAt: new Date().toISOString(),
          }
          return {
            ...old,
            comments: [...(Array.isArray(old.comments) ? old.comments : []), optimisticComment],
          }
        })

    try {
      if (editingComment) {
        await api.editComment(editingComment.id, body)
      } else {
        const parentId = replyTo?.parentId ?? replyTo?.id
        await api.postPracticeComment(id, body, parentId)
      }
      setCommentBody("")
      setReplyTo(null)
      setEditingComment(null)
      await load()
    } catch (err) {
      rollback()
      Alert.alert(
        editingComment ? "Could not update comment" : "Could not post comment",
        err instanceof Error ? err.message : "Something went wrong"
      )
    } finally {
      setPosting(false)
    }
  }

  function confirmDeleteComment(comment: PracticeComment) {
    Alert.alert(
      "Delete comment?",
      "This can't be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => void deleteComment(comment),
        },
      ]
    )
  }

  async function deleteComment(comment: PracticeComment) {
    const rollback = patchPracticeOptimistically((old) => ({
      ...old,
      comments: (Array.isArray(old.comments) ? old.comments : []).filter(
        (c: PracticeComment) => c.id !== comment.id
      ),
    }))
    try {
      await api.deleteComment(comment.id)
      if (editingComment?.id === comment.id) cancelCommentForm()
      if (replyTo?.id === comment.id || replyTo?.parentId === comment.id) setReplyTo(null)
      await load()
    } catch (err) {
      rollback()
      Alert.alert(
        "Could not delete comment",
        err instanceof Error ? err.message : "Something went wrong"
      )
    }
  }

  function setPublishedTo(next: boolean) {
    Alert.alert(
      next ? "Publish practice?" : "Unpublish practice?",
      next
        ? "Athletes will be able to see it and get a notification."
        : "Athletes won't see it until you publish it again.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: next ? "Publish" : "Unpublish",
          onPress: async () => {
            setBusy("publish")
            const rollback = patchPracticeOptimistically((old) => ({ ...old, published: next }))
            try {
              await api.updatePractice(practiceKey, formToBody(practiceToForm(currentPractice), next))
              void queryClient.invalidateQueries({ queryKey: ["practices"] })
              await load()
            } catch (err) {
              rollback()
              Alert.alert(
                next ? "Could not publish" : "Could not unpublish",
                err instanceof Error ? err.message : "Something went wrong"
              )
            } finally {
              setBusy(null)
            }
          },
        },
      ]
    )
  }

  async function savePrivateCopy() {
    setBusy("copy")
    try {
      const copy = await api.duplicatePractice(practiceKey, { asPrivate: true })
      void queryClient.invalidateQueries({ queryKey: ["practices"] })
      Alert.alert("Saved a private copy", "It's in your practices, dated today.", [
        { text: "Stay here", style: "cancel" },
        { text: "Open copy", onPress: () => router.push(`/practices/${copy.id}`) },
      ])
    } catch (err) {
      Alert.alert("Could not copy practice", err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setBusy(null)
    }
  }

  function confirmDelete() {
    actions.confirmDelete(practiceKey, isPrivate, {
      onStart: () => setBusy("delete"),
      onDone: () => router.back(),
      onError: () => setBusy(null),
    })
  }

  function startReply(comment: PracticeComment) {
    setEditingComment(null)
    setReplyTo(comment)
    setCommentBody("")
    commentInputRef.current?.focus()
  }

  const menuSections: MenuSection[] = [
    {
      items: isPrivate
        ? []
        : [
            {
              label: "Attendance",
              symbol: "person.crop.circle.badge.checkmark",
              onPress: () => router.push(`/practices/attendance?id=${encodeURIComponent(practiceKey)}`),
            },
          ],
    },
    {
      title: "Share",
      submenu: { symbol: "square.and.arrow.up" },
      items: [
        // A private practice has no public URL, so there is nothing to copy.
        ...(!isPrivate ? [{ label: "Copy link", symbol: "link", onPress: () => void copyShareLink() }] : []),
        { label: "Copy as text", symbol: "doc.on.doc", onPress: () => void copyShareText() },
        { label: "Share PDF", symbol: "doc.text", disabled: shareBusy !== null, onPress: () => void sharePdf() },
        { label: "Share PNG", symbol: "photo", disabled: shareBusy !== null, onPress: () => void sharePng() },
        {
          label: "Save to Photos",
          symbol: "photo.badge.arrow.down",
          disabled: shareBusy !== null,
          onPress: () => void saveToPhotos(),
        },
      ],
    },
    {
      items: [
        ...(canEdit && !isPrivate
          ? [
              {
                label: published ? "Unpublish" : "Publish",
                symbol: published ? "eye.slash" : "eye",
                disabled: busy !== null,
                onPress: () => setPublishedTo(!published),
              },
            ]
          : []),
        ...(canEdit
          ? [
              {
                label: "Duplicate",
                symbol: "plus.square.on.square",
                disabled: busy !== null,
                onPress: () => void actions.duplicate(practiceKey),
              },
            ]
          : []),
        ...(PRIVATE_PRACTICES_ENABLED && !isPrivate
          ? [
              {
                label: "Save a private copy",
                symbol: "square.and.arrow.down",
                disabled: busy !== null,
                onPress: () => void savePrivateCopy(),
              },
            ]
          : []),
      ],
    },
    {
      items: canEdit
        ? [
            {
              label: isPrivate ? "Delete practice" : "Move to Trash",
              symbol: "trash",
              destructive: true,
              disabled: busy !== null,
              onPress: confirmDelete,
            },
          ]
        : [],
    },
  ]
  const actionsHeader = (
    <CollapsingTabHeader
      title={String(practice.title ?? "Practice")}
      header={collapse.header}
      back={{ fallbackHref: "/practices" }}
      rightAction={
        <HeaderMenu label="More actions" busy={busy !== null || actions.duplicating || shareBusy !== null} sections={menuSections} />
      }
      rightPrimary={
        canEdit ? (
          <ToolbarButton icon="pencil" label="Edit" variant="headerPrimary" onPress={() => actions.edit(practiceKey)} />
        ) : undefined
      }
    />
  )

  const topLevel = comments.filter((comment) => !comment.parentId)
  const repliesFor = (parentId: string) => comments.filter((comment) => comment.parentId === parentId)
  const rows = groupPracticeSetsIntoRows(sets)

  return (
    <Screen style={{ paddingBottom: 0, paddingTop: 0 }}>
      <AnimatedScrollView
        {...collapse.scrollProps}
        contentContainerStyle={{ paddingBottom: tabBarPad + spacing.md, paddingTop: collapse.paddingTop }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <View style={styles.titleRow}>
          <Text style={styles.title}>{String(practice.title ?? "Practice")}</Text>
          {isPrivate ? (
            <View style={[styles.badge, styles.badgeGold]}>
              <Text style={[styles.badgeText, styles.badgeTextGold]}>Private</Text>
            </View>
          ) : canEdit && !published ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>Draft</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.meta}>
          {practice.startsAt ? (
            <MetaLine icon="calendar">
              <RelativeDateText
                value={String(practice.startsAt)}
                kind="event"
                timeZone={timeZone}
                absolute={formatFullDate(String(practice.startsAt), timeZone)}
                style={styles.metaText}
              />
              <Text style={styles.metaText}> · </Text>
              <ZonedTimeText
                startsAt={String(practice.startsAt)}
                endsAt={practice.endsAt ? String(practice.endsAt) : null}
                timeZone={timeZone}
                style={styles.metaText}
              />
            </MetaLine>
          ) : null}
          {practice.location ? (
            <MetaLine icon="mapPin">
              <Text style={styles.metaText}>{String(practice.location)}</Text>
            </MetaLine>
          ) : null}
          <MetaLine icon="waves">
            <Text style={styles.metaText}>
              {totalDistance > 0 ? formatPracticeDistance(totalDistance, course) : course}
            </Text>
          </MetaLine>
          {tags.length ? (
            <MetaLine icon="tag">
              <Text style={styles.metaText}>{tags.join(", ")}</Text>
            </MetaLine>
          ) : null}
        </View>

        {canEdit && lockedByOther ? (
          <View accessibilityRole="text" style={styles.lockNotice}>
            <View style={styles.lockDot} />
            <Text style={styles.lockText}>
              {editLock?.lockedBy?.name?.trim() || "Another coach"} is editing this practice.
            </Text>
          </View>
        ) : null}

        {practice.focus && !isHtmlEmpty(String(practice.focus)) ? (
          <View style={styles.focus}>
            <FormattedText html={String(practice.focus)} />
          </View>
        ) : null}

        {error ? (
          <ErrorBlock message={error instanceof Error ? error.message : "Failed to load practice"} />
        ) : null}

        <View style={styles.setsCard}>
          {rows.length === 0 ? (
            <Text style={styles.empty}>No sets yet.</Text>
          ) : (
            rows.map((row, rowIndex) => (
              <View key={row[0].id} style={[styles.setRow, rowIndex > 0 && styles.setRowDivided]}>
                {row.map((set, index) => (
                  <View key={set.id} style={[styles.set, index > 0 && styles.setBeside]}>
                    <View style={styles.setHeader}>
                      <Text style={styles.setTitle}>{set.title || `Set ${set.order + 1}`}</Text>
                      {set.distance ? (
                        <Text style={styles.setDistance}>{set.distance.toLocaleString()}</Text>
                      ) : null}
                    </View>
                    {isHtmlEmpty(set.content) ? null : <FormattedText html={set.content} />}
                  </View>
                ))}
              </View>
            ))
          )}
          {totalDistance > 0 ? (
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Total</Text>
              <Text style={styles.totalValue}>{formatPracticeDistance(totalDistance, course)}</Text>
            </View>
          ) : null}
        </View>

        {isPrivate ? null : (
          <View style={styles.comments}>
            <Text style={styles.sectionLabel}>
              Comments{comments.length ? ` · ${comments.length}` : ""}
            </Text>
            {topLevel.length === 0 ? (
              <Text style={styles.empty}>No comments yet. Start the conversation.</Text>
            ) : (
              topLevel.map((comment) => (
                <View key={comment.id} style={styles.thread}>
                  <CommentItem
                    comment={comment}
                    canEditComment={!!user && comment.authorId === user.id}
                    canDeleteComment={isStaff || (!!user && comment.authorId === user.id)}
                    onReply={() => startReply(comment)}
                    onEdit={() => {
                      startEdit(comment)
                      commentInputRef.current?.focus()
                    }}
                    onDelete={() => confirmDeleteComment(comment)}
                  />
                  {repliesFor(comment.id).map((reply) => (
                    <View key={reply.id} style={styles.reply}>
                      <CommentItem
                        comment={reply}
                        canEditComment={!!user && reply.authorId === user.id}
                        canDeleteComment={isStaff || (!!user && reply.authorId === user.id)}
                        onReply={() => startReply(reply)}
                        onEdit={() => {
                          startEdit(reply)
                          commentInputRef.current?.focus()
                        }}
                        onDelete={() => confirmDeleteComment(reply)}
                      />
                    </View>
                  ))}
                </View>
              ))
            )}

            {replyTo || editingComment ? (
              <View style={styles.composerContext}>
                <Text numberOfLines={1} style={styles.composerContextText}>
                  {editingComment
                    ? "Editing your comment"
                    : `Replying to ${replyTo?.authorName ?? "someone"}`}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Cancel"
                  hitSlop={8}
                  onPress={cancelCommentForm}
                >
                  <Icon name="x" size={14} color={c.textSecondary} />
                </Pressable>
              </View>
            ) : null}
            <View style={styles.composer}>
              <TextInput
                ref={commentInputRef}
                accessibilityLabel={editingComment ? "Edit comment" : replyTo ? "Write a reply" : "Add a comment"}
                value={commentBody}
                onChangeText={setCommentBody}
                placeholder={replyTo ? "Write a reply…" : "Add a comment…"}
                placeholderTextColor={c.textTertiary}
                keyboardAppearance={colorScheme}
                multiline
                style={styles.composerInput}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={editingComment ? "Save" : "Post"}
                disabled={posting || !commentBody.trim()}
                onPress={() => void submitComment()}
                style={({ pressed }) => [
                  styles.sendButton,
                  !commentBody.trim() && styles.sendButtonDisabled,
                  pressed && styles.sendButtonPressed,
                ]}
              >
                {posting ? (
                  <ActivityIndicator size="small" color={c.accent} />
                ) : (
                  <Icon name={editingComment ? "check" : "arrowUp"} size={16} color={c.accent} />
                )}
              </Pressable>
            </View>
          </View>
        )}
      </AnimatedScrollView>
      {actionsHeader}

      {/* Off-screen mirror captured to PNG for Share PNG / Save to Photos — never shown in the layout. */}
      <View pointerEvents="none" style={{ position: "absolute", top: 0, left: -10000 }}>
        <PracticeExportCapture
          ref={exportCaptureRef}
          title={String(practice.title ?? "Practice")}
          showDraft={isStaff && !isPrivate && !published}
          startsAt={String(practice.startsAt ?? new Date().toISOString())}
          endsAt={String(practice.endsAt ?? practice.startsAt ?? new Date().toISOString())}
          timeZone={timeZone}
          location={String(practice.location ?? "")}
          course={course}
          focus={practice.focus ? String(practice.focus) : null}
          tags={tags}
          sets={shareSets}
          totalDistance={totalDistance}
        />
      </View>

    </Screen>
  )
}

function MetaLine({ icon, children }: { icon: Parameters<typeof Icon>[0]["name"]; children: ReactNode }) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  return (
    <View style={styles.metaLine}>
      <Icon name={icon} size={14} color={c.textTertiary} />
      <View style={styles.metaLineText}>{children}</View>
    </View>
  )
}

function CommentItem({
  comment,
  canEditComment,
  canDeleteComment,
  onReply,
  onEdit,
  onDelete,
}: {
  comment: PracticeComment
  canEditComment: boolean
  canDeleteComment: boolean
  onReply: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const name = String(comment.authorName ?? "Someone")
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("")
  const pending = comment.id.startsWith("optimistic-")
  return (
    <View style={[styles.comment, pending && styles.commentPending]}>
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>{initials || "?"}</Text>
      </View>
      <View style={styles.commentBody}>
        <View style={styles.commentHeader}>
          <Text numberOfLines={1} style={styles.commentAuthor}>
            {name}
          </Text>
          {comment.authorStaffTitle ? <StaffBadge title={comment.authorStaffTitle} size={13} /> : null}
          {comment.createdAt ? (
            <RelativeDateText
              value={String(comment.createdAt)}
              kind="instant"
              absolute={formatDateTime(String(comment.createdAt))}
              style={styles.commentTime}
            />
          ) : null}
          {comment.editedAt ? <Text style={styles.commentTime}>· Edited</Text> : null}
        </View>
        <Text style={styles.commentText}>{comment.body}</Text>
        {pending ? null : (
          <View style={styles.commentActions}>
            <CommentAction label="Reply" onPress={onReply} />
            {canEditComment ? <CommentAction label="Edit" onPress={onEdit} /> : null}
            {canDeleteComment ? <CommentAction label="Delete" onPress={onDelete} /> : null}
          </View>
        )}
      </View>
    </View>
  )
}

function CommentAction({ label, onPress }: { label: string; onPress: () => void }) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={6} onPress={onPress}>
      {({ pressed }) => (
        <Text style={[styles.commentActionText, pressed && styles.commentActionPressed]}>{label}</Text>
      )}
    </Pressable>
  )
}

type DetailStyles = ReturnType<typeof makeStyles>

/** Mirrors the loaded page: title, meta lines, action row, and the sets card. */
function PracticeDetailSkeleton({ styles }: { styles: DetailStyles }) {
  return (
    <View accessibilityLabel="Loading practice">
      <Skeleton style={{ height: 28, width: "70%", marginTop: spacing.xs }} />
      <View style={{ gap: 8, marginTop: spacing.sm }}>
        <Skeleton style={{ height: 14, width: "60%" }} />
        <Skeleton style={{ height: 14, width: "40%" }} />
        <Skeleton style={{ height: 14, width: "30%" }} />
      </View>
      <View style={[styles.setsCard, { gap: spacing.md }]}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={{ gap: 8 }}>
            <Skeleton style={{ height: 16, width: "35%" }} />
            <Skeleton style={{ height: 13, width: "85%" }} />
            <Skeleton style={{ height: 13, width: "65%" }} />
          </View>
        ))}
      </View>
    </View>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    titleRow: {
      alignItems: "flex-start",
      flexDirection: "row",
      gap: spacing.xs,
      marginTop: spacing.xs,
    },
    title: { color: c.text, flex: 1, fontSize: 26, fontWeight: "700", letterSpacing: -0.4 },
    badge: {
      backgroundColor: c.bgContainer,
      borderColor: c.borderSecondary,
      borderRadius: 999,
      borderWidth: 1,
      marginTop: 6,
      paddingHorizontal: 8,
      paddingVertical: 2,
    },
    badgeGold: { backgroundColor: c.primaryBg, borderColor: c.primaryBorder },
    badgeText: { color: c.textSecondary, fontSize: 11, fontWeight: "700", textTransform: "uppercase" },
    badgeTextGold: { color: c.accent },
    meta: { gap: 6, marginTop: spacing.sm },
    metaLine: { alignItems: "center", flexDirection: "row", gap: 8 },
    metaLineText: { alignItems: "center", flex: 1, flexDirection: "row", flexWrap: "wrap" },
    metaText: { color: c.textSecondary, fontSize: 14 },
    pressed: { backgroundColor: c.bgHover },
    lockNotice: { alignItems: "center", flexDirection: "row", gap: 6, marginTop: spacing.sm },
    lockDot: { backgroundColor: c.warning, borderRadius: 3, height: 6, width: 6 },
    lockText: { color: c.warningText, fontSize: 12, fontWeight: "600" },
    focus: {
      backgroundColor: c.bgContainer,
      borderLeftColor: c.primary,
      borderLeftWidth: 3,
      borderRadius: 14,
      marginTop: spacing.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    setsCard: {
      backgroundColor: c.bgContainer,
      borderColor: c.borderSecondary,
      borderRadius: 14,
      borderWidth: 1,
      marginTop: spacing.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    setRow: { paddingVertical: spacing.sm },
    setRowDivided: { borderTopColor: c.borderSecondary, borderTopWidth: StyleSheet.hairlineWidth },
    set: {},
    // Sets joined into one row stack on a phone, kept together with a gold rule (web shows them side by side).
    setBeside: {
      borderLeftColor: c.primaryBorder,
      borderLeftWidth: 2,
      marginTop: spacing.sm,
      paddingLeft: spacing.sm,
    },
    setHeader: {
      alignItems: "baseline",
      flexDirection: "row",
      gap: spacing.sm,
      justifyContent: "space-between",
      marginBottom: 6,
    },
    setTitle: { color: c.text, flex: 1, fontSize: 16, fontWeight: "700" },
    setDistance: { color: c.textSecondary, fontSize: 14, fontVariant: ["tabular-nums"], fontWeight: "600" },
    totalRow: {
      borderTopColor: c.borderSecondary,
      borderTopWidth: StyleSheet.hairlineWidth,
      flexDirection: "row",
      justifyContent: "space-between",
      paddingTop: spacing.sm,
    },
    totalLabel: { color: c.textTertiary, fontSize: 13, fontWeight: "600" },
    totalValue: { color: c.text, fontSize: 14, fontVariant: ["tabular-nums"], fontWeight: "700" },
    empty: { color: c.textTertiary, fontSize: 14, paddingVertical: spacing.xs },
    comments: { marginTop: spacing.lg },
    sectionLabel: {
      color: c.accent,
      fontSize: 12,
      fontWeight: "700",
      letterSpacing: 0.4,
      marginBottom: spacing.xs,
      textTransform: "uppercase",
    },
    thread: { borderBottomColor: c.borderSecondary, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: spacing.sm },
    reply: { marginLeft: 40, marginTop: spacing.sm },
    comment: { flexDirection: "row", gap: spacing.sm },
    commentPending: { opacity: 0.6 },
    avatar: {
      alignItems: "center",
      backgroundColor: c.primaryBg,
      borderRadius: 16,
      height: 32,
      justifyContent: "center",
      width: 32,
    },
    avatarText: { color: c.accent, fontSize: 12, fontWeight: "700" },
    commentBody: { flex: 1, minWidth: 0 },
    commentHeader: { alignItems: "center", flexDirection: "row", flexWrap: "wrap", gap: 6 },
    commentAuthor: { color: c.text, flexShrink: 1, fontSize: 14, fontWeight: "700" },
    commentTime: { color: c.textTertiary, fontSize: 12 },
    commentText: { color: c.text, fontSize: 15, lineHeight: 21, marginTop: 2 },
    commentActions: { flexDirection: "row", gap: spacing.md, marginTop: 6 },
    commentActionText: { color: c.textTertiary, fontSize: 13, fontWeight: "600" },
    commentActionPressed: { color: c.text },
    composerContext: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.xs,
      justifyContent: "space-between",
      marginTop: spacing.sm,
      paddingHorizontal: spacing.xxs,
    },
    composerContextText: { color: c.textSecondary, flex: 1, fontSize: 13 },
    composer: {
      alignItems: "flex-end",
      backgroundColor: c.bgContainer,
      borderColor: c.borderSecondary,
      borderRadius: 20,
      borderWidth: 1,
      flexDirection: "row",
      gap: spacing.xs,
      marginTop: spacing.sm,
      paddingLeft: spacing.sm,
      paddingRight: 4,
      paddingVertical: 4,
    },
    composerInput: {
      color: c.text,
      flex: 1,
      fontSize: 15,
      maxHeight: 120,
      minHeight: 32,
      paddingVertical: 6,
    },
    sendButton: {
      alignItems: "center",
      backgroundColor: goldButton(c).backgroundColor,
      borderColor: goldButton(c).borderColor,
      borderRadius: 16,
      borderWidth: 1,
      height: 32,
      justifyContent: "center",
      width: 32,
    },
    sendButtonDisabled: { opacity: 0.4 },
    sendButtonPressed: { backgroundColor: goldButton(c).pressed },
  })
}
