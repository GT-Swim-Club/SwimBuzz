import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useRouter } from "expo-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  COURSES,
  PRIVATE_PRACTICES_ENABLED,
  formatPracticeDistance,
  isHtmlEmpty,
  isStaffRole,
} from "@swimbuzz/shared"
import { radii, spacing, type ColorPalette } from "@swimbuzz/tokens"
import { Button, ScrollView, goldButton, usePalette } from "@swimbuzz/ui"
import { api } from "../../../lib/api"
import { useAuth } from "../../../lib/auth"
import { useThemePreference } from "../../../lib/theme"
import { useUndoableState } from "../../../lib/use-undoable-state"
import { DateSelector, TimeSelector, TimeZoneSelector } from "../../DateTimeSelector"
import { FormattedText } from "../../FormattedText"
import { NativeMenu, type MenuSection } from "../../HeaderMenu"
import { Icon } from "../../Icon"
import { PracticeTagFilter, type PracticeTag } from "../../PracticeTagFilter"
import { SegmentedOption, SegmentedToggle } from "../../SegmentedToggle"
import { UndoRedoButtons } from "../../UndoRedoButtons"
import {
  emptyPracticeForm,
  emptySet,
  isPracticeSaveable,
  moveSet,
  practiceToForm,
  removeSetAt,
  totalDistance,
  withSavedSetIds,
  withStartTime,
  withVisibility,
  type Course,
  type PracticeForm,
  type SetForm,
} from "./practice-form"
import { RichTextSheet } from "./RichTextSheet"
import { SetCard } from "./SetCard"
import { usePracticeAutosave } from "./usePracticeAutosave"

const NO_TAGS: PracticeTag[] = []

/**
 * The practice editor (new and existing), web's PracticeEditor on a phone: autosaves as you go
 * under the same edit lock, with the details as one grouped list, focus and set workouts as rich
 * text, and sets you can add, reorder, place side by side, or delete. Shown full screen over the
 * tabs; Done saves, releases the lock and returns to the practice.
 */
export function PracticeEditorScreen({ practiceId }: { practiceId: string | null }) {
  const { user } = useAuth()
  const isStaff = !!user && isStaffRole(user.role)
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const insets = useSafeAreaInsets()
  const router = useRouter()

  const { data, isPending, error } = useQuery({
    queryKey: ["practice", practiceId],
    queryFn: () => api.getPractice(practiceId as string),
    enabled: Boolean(practiceId),
    // Always start editing from the latest saved version.
    staleTime: 0,
  })

  if (practiceId && (isPending || error || !data)) {
    return (
      <View style={[styles.screen, styles.center, { paddingTop: insets.top }]}>
        {error ? (
          <>
            <Text style={styles.blockedTitle}>Couldn&apos;t open this practice</Text>
            <Text style={styles.blockedBody}>{error.message}</Text>
            <Button label="Back" variant="secondary" onPress={() => router.back()} />
          </>
        ) : (
          <ActivityIndicator color={c.textSecondary} />
        )}
      </View>
    )
  }

  const initial = practiceId && data ? practiceToForm(data) : emptyPracticeForm(isStaff)
  return <EditorBody practiceId={practiceId} initial={initial} isStaff={isStaff} />
}

type RichTarget = { kind: "focus" } | { kind: "set"; key: string }

function EditorBody({
  practiceId,
  initial,
  isStaff,
}: {
  practiceId: string | null
  initial: PracticeForm
  isStaff: boolean
}) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const { colorScheme } = useThemePreference()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const queryClient = useQueryClient()
  const { value: form, set: setForm, replace, undo, redo, canUndo, canRedo } =
    useUndoableState(initial)
  const autosave = usePracticeAutosave({
    practiceId,
    form,
    onSaved: (saved) => replace((current) => withSavedSetIds(current, saved)),
  })
  const [richTarget, setRichTarget] = useState<RichTarget | null>(null)
  const [closing, setClosing] = useState(false)
  const saveAfterRender = useRef(false)
  const lostShown = useRef(false)

  const { data: catalog = NO_TAGS } = useQuery({
    queryKey: ["practice-tags"],
    queryFn: () => api.listPracticeTags(),
  })

  const isPrivate = form.visibility === "PRIVATE"
  const saveable = isPracticeSaveable(form)
  const distance = totalDistance(form)

  // Publish/Unpublish: save as soon as the new flag has rendered into the form.
  useEffect(() => {
    if (!saveAfterRender.current) return
    saveAfterRender.current = false
    void autosave.saveNow()
  }, [form, autosave])

  async function close() {
    if (closing) return
    setClosing(true)
    const id = await autosave.finish()
    void queryClient.invalidateQueries({ queryKey: ["practices"] })
    if (id) void queryClient.invalidateQueries({ queryKey: ["practice", id] })
    router.back()
    // A new practice opens its page once the editor is gone.
    if (!practiceId && id) setTimeout(() => router.push(`/practices/${id}`), 350)
  }

  // Lost the lock mid-session (someone took over): say so, then leave.
  useEffect(() => {
    if (!autosave.blocked || !autosave.ready || lostShown.current) return
    lostShown.current = true
    Alert.alert("Editing ended", autosave.blocked.message, [{ text: "OK", onPress: () => void close() }])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autosave.blocked, autosave.ready])

  function patch(next: Partial<PracticeForm>, historyKey?: string) {
    setForm((f) => ({ ...f, ...next }), historyKey)
  }

  function patchSet(key: string, next: Partial<SetForm>, historyKey?: string) {
    setForm(
      (f) => ({ ...f, sets: f.sets.map((set) => (set.key === key ? { ...set, ...next } : set)) }),
      historyKey
    )
  }

  async function requestPublished(next: boolean) {
    if (!saveable) {
      Alert.alert("Almost there", "Add a date, start and end time, and location first.")
      return
    }
    const go = async () => {
      // A brand-new practice is created as a draft first, then published.
      if (!autosave.persistedId) await autosave.saveNow()
      saveAfterRender.current = true
      setForm((f) => ({ ...f, published: next }))
    }
    Alert.alert(
      next ? "Publish practice?" : "Unpublish practice?",
      next
        ? "Athletes will be able to see it and get a notification."
        : "Athletes won't see it until you publish it again.",
      [
        { text: "Cancel", style: "cancel" },
        { text: next ? "Publish" : "Unpublish", onPress: () => void go() },
      ]
    )
  }

  function deleteSet(index: number) {
    const set = form.sets[index]
    const remove = () => setForm((f) => ({ ...f, sets: removeSetAt(f.sets, index) }))
    if (set && (set.title.trim() || !isHtmlEmpty(set.content) || set.distance)) {
      Alert.alert(`Delete set ${index + 1}?`, "You can undo this.", [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: remove },
      ])
    } else {
      remove()
    }
  }

  const richSet = richTarget?.kind === "set" ? form.sets.find((s) => s.key === richTarget.key) : null
  const richIndex = richSet ? form.sets.indexOf(richSet) : -1

  // Someone else is editing it: offer to take over (web's "Take over"), like web.
  if (autosave.blocked && !autosave.ready) {
    return (
      <View style={[styles.screen, styles.center, { paddingTop: insets.top }]}>
        <View style={styles.blockedIcon}>
          <Icon name="lock" size={26} color={c.accent} />
        </View>
        <Text style={styles.blockedTitle}>{autosave.blocked.message}</Text>
        <Text style={styles.blockedBody}>
          Taking over asks them to save and stop editing. Their latest changes are kept.
        </Text>
        <View style={styles.blockedActions}>
          <Button label="Back" variant="secondary" onPress={() => router.back()} style={styles.blockedButton} />
          <Button label="Take over" onPress={() => void autosave.takeOver()} style={styles.blockedButton} />
        </View>
      </View>
    )
  }

  const statusLabel = !saveable
    ? "Needs date, times & location"
    : autosave.status === "saving"
      ? "Saving…"
      : autosave.status === "error"
        ? "Couldn't save"
        : autosave.persistedId
          ? autosave.dirty
            ? "Editing…"
            : "Saved"
          : "Not saved yet"

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <UndoRedoButtons canUndo={canUndo} canRedo={canRedo} onUndo={undo} onRedo={redo} />
        <View style={styles.headerCenter}>
          <Text numberOfLines={1} style={styles.headerTitle}>
            {practiceId ? "Edit practice" : "New practice"}
          </Text>
          <View style={styles.statusRow}>
            {autosave.status === "saving" ? (
              <ActivityIndicator size="small" color={c.textTertiary} style={styles.statusSpinner} />
            ) : autosave.status === "saved" && !autosave.dirty ? (
              <Icon name="check" size={12} color={c.textTertiary} />
            ) : null}
            <Text
              numberOfLines={1}
              style={[styles.statusText, autosave.status === "error" && styles.statusError]}
            >
              {statusLabel}
            </Text>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={autosave.untouched ? "Cancel" : "Done"}
          disabled={closing}
          onPress={() => void close()}
          style={({ pressed }) => [
            styles.doneButton,
            autosave.untouched && styles.cancelButton,
            pressed && (autosave.untouched ? styles.cancelButtonPressed : styles.doneButtonPressed),
          ]}
        >
          {closing ? (
            <ActivityIndicator size="small" color={c.accent} />
          ) : (
            <Text style={[styles.doneText, autosave.untouched && styles.cancelText]}>
              {autosave.untouched ? "Cancel" : "Done"}
            </Text>
          )}
        </Pressable>
      </View>
      {autosave.error ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{autosave.error}</Text>
        </View>
      ) : null}

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          <TextInput
            accessibilityLabel="Practice title"
            value={form.title}
            onChangeText={(title) => patch({ title }, "title")}
            placeholder="Untitled Practice"
            placeholderTextColor={c.textQuaternary}
            keyboardAppearance={colorScheme}
            returnKeyType="done"
            style={styles.title}
          />
          <View style={styles.badges}>
            <View style={[styles.badge, form.published && !isPrivate && styles.badgeLive]}>
              <Text style={[styles.badgeText, form.published && !isPrivate && styles.badgeTextLive]}>
                {isPrivate ? "Private" : form.published ? "Published" : "Draft"}
              </Text>
            </View>
            {distance > 0 ? (
              <Text style={styles.badgeMeta}>{formatPracticeDistance(distance, form.course)}</Text>
            ) : null}
          </View>

          <Group>
            <DateSelector
              value={form.date}
              onChange={(date) => patch({ date })}
              renderTrigger={(open, display, control) => (
                <Row first icon="calendar" label="Date" value={display} placeholder="Choose a date" onPress={open}>
                {control}
              </Row>
              )}
            />
            <TimeSelector
              value={form.startTime}
              onChange={(value) => setForm((f) => withStartTime(f, value))}
              renderTrigger={(open, display, control) => (
                <Row icon="clock" label="Starts" value={display} placeholder="Choose a time" onPress={open}>
                {control}
              </Row>
              )}
            />
            <TimeSelector
              value={form.endTime}
              onChange={(endTime) => patch({ endTime })}
              after={form.startTime}
              renderTrigger={(open, display, control) => (
                <Row icon="clock" label="Ends" value={display} placeholder="Choose a time" onPress={open} muteIcon>
                {control}
              </Row>
              )}
            />
            <TimeZoneSelector
              label="Time zone"
              value={form.timeZone}
              date={form.date}
              onChange={(timeZone) => patch({ timeZone })}
              renderTrigger={(_, display) => (
                <Row icon="monitor" label="Time zone" value={display} placeholder="Choose" opensMenu muteIcon />
              )}
            />
            <Row icon="mapPin" label="Location">
              <TextInput
                accessibilityLabel="Location"
                value={form.location}
                onChangeText={(location) => patch({ location }, "location")}
                placeholder="Add a location"
                placeholderTextColor={c.textTertiary}
                keyboardAppearance={colorScheme}
                returnKeyType="done"
                style={styles.rowInput}
              />
            </Row>
            <Row icon="waves" label="Course">
              <SegmentedToggle selectedIndex={Math.max(0, COURSES.indexOf(form.course))}>
                {COURSES.map((course) => (
                  <SegmentedOption
                    key={course}
                    flex
                    selected={form.course === course}
                    accessibilityLabel={course}
                    onPress={() => patch({ course: course as Course })}
                  >
                    <Text style={[styles.toggleText, form.course === course && styles.toggleTextOn]}>
                      {course}
                    </Text>
                  </SegmentedOption>
                ))}
              </SegmentedToggle>
            </Row>
          </Group>

          <Group>
            <PracticeTagFilter
              tags={catalog}
              selected={form.tags}
              canManage={isStaff}
              onChangeTags={(next) => queryClient.setQueryData(["practice-tags"], next)}
              onChangeSelected={(tags) => patch({ tags })}
              renderTrigger={(open) => (
                <Row
                  first
                  icon="tag"
                  label="Tags"
                  value={form.tags.join(", ")}
                  placeholder="None"
                  menu={[
                    {
                      // A tag since deleted from the shared list still shows here, so it can be taken off.
                      items: [...new Set([...catalog.map((tag) => tag.name), ...form.tags])].map((name) => ({
                        label: name,
                        selected: form.tags.includes(name),
                        onPress: () =>
                          setForm((f) => ({
                            ...f,
                            tags: f.tags.includes(name) ? f.tags.filter((tag) => tag !== name) : [...f.tags, name],
                          })),
                      })),
                    },
                    // Adding and removing shared tags needs a text field, so staff get the tag sheet for that.
                    { items: isStaff ? [{ label: "Edit tags…", symbol: "pencil", onPress: open }] : [] },
                  ]}
                />
              )}
            />
            {isStaff && PRIVATE_PRACTICES_ENABLED && !form.published ? (
              <Row icon="user" label="Who can see it">
                <SegmentedToggle selectedIndex={isPrivate ? 1 : 0}>
                  <SegmentedOption
                    flex
                    selected={!isPrivate}
                    accessibilityLabel="Team"
                    onPress={() => setForm((f) => withVisibility(f, "TEAM"))}
                  >
                    <Text style={[styles.toggleText, !isPrivate && styles.toggleTextOn]}>Team</Text>
                  </SegmentedOption>
                  <SegmentedOption
                    flex
                    selected={isPrivate}
                    accessibilityLabel="Only me"
                    onPress={() => setForm((f) => withVisibility(f, "PRIVATE"))}
                  >
                    <Text style={[styles.toggleText, isPrivate && styles.toggleTextOn]}>Only me</Text>
                  </SegmentedOption>
                </SegmentedToggle>
              </Row>
            ) : null}
            {isStaff && !isPrivate ? (
              <Row icon="eye" label="Published" hint="Athletes can see it">
                <Switch
                  accessibilityLabel="Published"
                  value={form.published}
                  onValueChange={(next) => void requestPublished(next)}
                  trackColor={{ false: c.switchTrack, true: c.primary }}
                  thumbColor={c.switchThumb}
                />
              </Row>
            ) : isPrivate ? (
              <Row icon="lock" label="Only you can see this practice" />
            ) : null}
          </Group>

          <Text style={styles.sectionLabel}>Focus / Notes</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Edit focus and notes"
            onPress={() => setRichTarget({ kind: "focus" })}
            style={({ pressed }) => [styles.focusCard, pressed && styles.pressed]}
          >
            {isHtmlEmpty(form.focus) ? (
              <View style={styles.placeholderRow}>
                <Icon name="pencil" size={14} color={c.textTertiary} />
                <Text style={styles.placeholder}>Add a focus or notes</Text>
              </View>
            ) : (
              <FormattedText html={form.focus} />
            )}
          </Pressable>

          <View style={styles.setsHeader}>
            <Text style={styles.sectionLabel}>Sets</Text>
            {distance > 0 ? (
              <Text style={styles.setsTotal}>{formatPracticeDistance(distance, form.course)}</Text>
            ) : null}
          </View>
          <View style={styles.sets}>
            {form.sets.map((set, index) => (
              <SetCard
                key={set.key}
                set={set}
                index={index}
                course={form.course}
                onChange={(next, historyKey) => patchSet(set.key, next, historyKey)}
                onEditWorkout={() => setRichTarget({ kind: "set", key: set.key })}
                menu={[
                  {
                    items: [
                      {
                        label: "Move up",
                        symbol: "arrow.up",
                        disabled: index === 0,
                        onPress: () => setForm((f) => ({ ...f, sets: moveSet(f.sets, index, -1) })),
                      },
                      {
                        label: "Move down",
                        symbol: "arrow.down",
                        disabled: index === form.sets.length - 1,
                        onPress: () => setForm((f) => ({ ...f, sets: moveSet(f.sets, index, 1) })),
                      },
                      ...(index > 0
                        ? [
                            {
                              label: set.startsNewRow ? `Put beside set ${index}` : "Put on its own row",
                              symbol: "rectangle.split.2x1",
                              onPress: () => patchSet(set.key, { startsNewRow: !set.startsNewRow }),
                            },
                          ]
                        : []),
                    ],
                  },
                  {
                    items: [
                      { label: "Delete set", symbol: "trash", destructive: true, onPress: () => deleteSet(index) },
                    ],
                  },
                ]}
              />
            ))}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add set"
            onPress={() => setForm((f) => ({ ...f, sets: [...f.sets, emptySet()] }))}
            style={({ pressed }) => [styles.addSet, pressed && styles.pressed]}
          >
            <Icon name="plus" size={16} color={c.accent} />
            <Text style={styles.addSetText}>Add set</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>

      {richTarget?.kind === "focus" ? (
        <RichTextSheet
          title="Focus / Notes"
          initialHtml={form.focus}
          placeholder="What's the focus today?"
          onDone={(focus) => {
            if (focus !== form.focus) patch({ focus })
          }}
          onClose={() => setRichTarget(null)}
        />
      ) : richSet ? (
        <RichTextSheet
          title={richSet.title.trim() || `Set ${richIndex + 1}`}
          initialHtml={richSet.content}
          placeholder="Warmup: 400 free, 200 kick…"
          onDone={(content) => {
            if (content !== richSet.content) patchSet(richSet.key, { content })
          }}
          onClose={() => setRichTarget(null)}
        />
      ) : null}
    </View>
  )
}

function Group({ children }: { children: ReactNode }) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  return <View style={styles.group}>{children}</View>
}

/** A row in a grouped list: icon and label on the left, a value (›) or a control on the right. */
function Row({
  icon,
  label,
  value,
  placeholder,
  hint,
  onPress,
  menu,
  opensMenu = menu != null,
  first = false,
  muteIcon = false,
  children,
}: {
  icon: Parameters<typeof Icon>[0]["name"]
  label: string
  value?: string
  placeholder?: string
  hint?: string
  onPress?: () => void
  /** Choices in the phone's own drop-down (instead of onPress). */
  menu?: MenuSection[]
  /** Drawn as a drop-down's row (⌃⌄), for one already wrapped in a menu. */
  opensMenu?: boolean
  first?: boolean
  /** Rows continuing the one above (Ends after Starts) keep the icon column but blank. */
  muteIcon?: boolean
  children?: ReactNode
}) {
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const body = (
    <>
      <View style={styles.rowIcon}>
        {muteIcon ? null : <Icon name={icon} size={17} color={c.textSecondary} />}
      </View>
      <View style={[styles.rowMain, !first && styles.rowDivided]}>
        <View style={styles.rowLabelWrap}>
          <Text numberOfLines={children ? 1 : 2} style={styles.rowLabel}>
            {label}
          </Text>
          {hint ? <Text style={styles.rowHint}>{hint}</Text> : null}
        </View>
        {children ? (
          <View style={styles.rowControl}>{children}</View>
        ) : onPress || opensMenu ? (
          <View style={styles.rowValueWrap}>
            <Text numberOfLines={1} style={[styles.rowValue, !value && styles.rowPlaceholder]}>
              {value || placeholder}
            </Text>
            <Icon
              name={opensMenu ? "chevronsUpDown" : "chevronRight"}
              size={opensMenu ? 14 : 16}
              color={c.textQuaternary}
            />
          </View>
        ) : null}
      </View>
    </>
  )
  if (menu) {
    return (
      <NativeMenu label={`${label}: ${value || placeholder || ""}`} sections={menu}>
        <View style={styles.row}>{body}</View>
      </NativeMenu>
    )
  }
  if (!onPress) return <View style={styles.row}>{body}</View>
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value || placeholder || ""}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {body}
    </Pressable>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    screen: { backgroundColor: c.bgContainer, flex: 1 },
    flex: { flex: 1 },
    center: { alignItems: "center", gap: spacing.sm, justifyContent: "center", paddingHorizontal: spacing.lg },
    header: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    headerCenter: { alignItems: "center", flex: 1, minWidth: 0 },
    headerTitle: { color: c.text, fontSize: 16, fontWeight: "700" },
    statusRow: { alignItems: "center", flexDirection: "row", gap: 4, marginTop: 1 },
    statusSpinner: { transform: [{ scale: 0.6 }], height: 12, width: 12 },
    statusText: { color: c.textTertiary, fontSize: 12 },
    statusError: { color: c.error },
    doneButton: {
      alignItems: "center",
      backgroundColor: goldButton(c).backgroundColor,
      borderColor: goldButton(c).borderColor,
      borderRadius: 999,
      borderWidth: 1,
      justifyContent: "center",
      minWidth: 72,
      paddingHorizontal: 16,
      paddingVertical: 7,
    },
    doneButtonPressed: { backgroundColor: goldButton(c).pressed },
    doneText: { color: c.accent, fontSize: 15, fontWeight: "600" },
    // Nothing in the new practice yet: leaving saves nothing, so the button is a quiet Cancel.
    cancelButton: { backgroundColor: c.bgContainer, borderColor: c.border },
    cancelButtonPressed: { backgroundColor: c.bgHover },
    cancelText: { color: c.textSecondary },
    errorBanner: {
      backgroundColor: c.errorBg,
      borderColor: c.errorBorder,
      borderRadius: radii.md,
      borderWidth: 1,
      marginHorizontal: spacing.md,
      marginBottom: spacing.xs,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
    },
    errorText: { color: c.error, fontSize: 13 },
    content: { paddingHorizontal: spacing.md, paddingTop: spacing.xs },
    title: {
      color: c.text,
      fontSize: 28,
      fontWeight: "700",
      letterSpacing: -0.4,
      paddingVertical: spacing.xs,
    },
    badges: { alignItems: "center", flexDirection: "row", gap: spacing.xs, marginBottom: spacing.md },
    badge: {
      backgroundColor: c.bgContainer,
      borderColor: c.borderSecondary,
      borderRadius: 999,
      borderWidth: 1,
      paddingHorizontal: 8,
      paddingVertical: 2,
    },
    badgeLive: { backgroundColor: c.primaryBg, borderColor: c.primaryBorder },
    badgeText: { color: c.textSecondary, fontSize: 11, fontWeight: "700", textTransform: "uppercase" },
    badgeTextLive: { color: c.accent },
    badgeMeta: { color: c.textTertiary, fontSize: 13, fontVariant: ["tabular-nums"] },
    group: {
      backgroundColor: c.bgContainer,
      borderColor: c.borderSecondary,
      borderRadius: 14,
      borderWidth: 1,
      marginBottom: spacing.md,
      overflow: "hidden",
    },
    row: { alignItems: "stretch", flexDirection: "row", minHeight: 48, paddingLeft: spacing.sm },
    rowIcon: { alignItems: "center", justifyContent: "center", width: 26 },
    rowMain: {
      alignItems: "center",
      flex: 1,
      flexDirection: "row",
      gap: spacing.sm,
      marginLeft: spacing.xs,
      paddingRight: spacing.sm,
      paddingVertical: 8,
    },
    rowDivided: { borderTopColor: c.borderSecondary, borderTopWidth: StyleSheet.hairlineWidth },
    rowLabelWrap: { flexShrink: 1 },
    rowLabel: { color: c.text, fontSize: 16 },
    rowHint: { color: c.textTertiary, fontSize: 12, marginTop: 1 },
    rowValueWrap: { alignItems: "center", flex: 1, flexDirection: "row", gap: 4, justifyContent: "flex-end" },
    rowValue: { color: c.textSecondary, flexShrink: 1, fontSize: 16, textAlign: "right" },
    rowPlaceholder: { color: c.textTertiary },
    rowControl: { alignItems: "center", flex: 1, flexDirection: "row", justifyContent: "flex-end" },
    rowInput: { color: c.text, fontSize: 16, minWidth: 140, paddingVertical: 4, textAlign: "right" },
    toggleText: { color: c.textSecondary, fontSize: 13, fontWeight: "500" },
    toggleTextOn: { color: c.accent, fontWeight: "600" },
    pressed: { backgroundColor: c.bgHover },
    sectionLabel: {
      color: c.accent,
      fontSize: 12,
      fontWeight: "700",
      letterSpacing: 0.4,
      marginBottom: spacing.xs,
      marginLeft: spacing.xxs,
      textTransform: "uppercase",
    },
    focusCard: {
      backgroundColor: c.bgContainer,
      borderColor: c.borderSecondary,
      borderRadius: 14,
      borderWidth: 1,
      marginBottom: spacing.md,
      minHeight: 52,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.sm,
    },
    placeholderRow: { alignItems: "center", flexDirection: "row", gap: 6, paddingVertical: 4 },
    placeholder: { color: c.textTertiary, fontSize: 15 },
    setsHeader: { alignItems: "baseline", flexDirection: "row", justifyContent: "space-between" },
    setsTotal: { color: c.textSecondary, fontSize: 13, fontVariant: ["tabular-nums"], fontWeight: "600" },
    sets: { gap: spacing.sm },
    addSet: {
      alignItems: "center",
      borderColor: c.primaryBorder,
      borderRadius: 14,
      borderStyle: "dashed",
      borderWidth: 1,
      flexDirection: "row",
      gap: 6,
      justifyContent: "center",
      marginTop: spacing.sm,
      minHeight: 48,
    },
    addSetText: { color: c.accent, fontSize: 15, fontWeight: "600" },
    blockedIcon: {
      alignItems: "center",
      backgroundColor: c.primaryBg,
      borderRadius: 28,
      height: 56,
      justifyContent: "center",
      width: 56,
    },
    blockedTitle: { color: c.text, fontSize: 18, fontWeight: "700", textAlign: "center" },
    blockedBody: { color: c.textSecondary, fontSize: 14, lineHeight: 20, textAlign: "center" },
    blockedActions: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm },
    blockedButton: { minWidth: 120 },
  })
}
