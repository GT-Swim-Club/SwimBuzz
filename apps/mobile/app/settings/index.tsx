import { useEffect, useMemo, useRef, useState } from "react"
import { Alert, StyleSheet, Switch, View } from "react-native"
import { Redirect } from "expo-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  NOTIFICATION_PREFERENCE_META,
  formatRoleLabel,
  notificationPreferenceDescription,
  STAFF_TITLE_LABELS,
  visibleNotificationPreferences,
  type NotificationPreferenceKey,
  type NotificationPreferences,
  type NotificationSettingsViewer,
} from "@swimbuzz/shared"
import { ErrorBlock, Screen, Skeleton, usePalette } from "@swimbuzz/ui"
import { spacing } from "@swimbuzz/tokens"
import { GroupLabel, Panel, PanelRow } from "../../src/components/Panel"
import { ProfilePictureSettings } from "../../src/components/ProfilePictureSettings"
import { PushNotificationsRow } from "../../src/components/PushNotificationsRow"
import { TextToggle } from "../../src/components/TextToggle"
import { api } from "../../src/lib/api"
import { AnimatedScrollView, CollapsingTabHeader, useCollapsingHeader } from "../../src/components/CollapsingTabHeader"
import { useTabBarScrollPadding } from "../../src/lib/tab-bar"
import { useAuth } from "../../src/lib/auth"
import {
  useThemePreference,
  type ThemePreference,
} from "../../src/lib/theme"

export default function SettingsScreen() {
  const { user, loading } = useAuth()
  const c = usePalette()
  const tabBarPad = useTabBarScrollPadding()
  const collapse = useCollapsingHeader()
  const pageHeader = <CollapsingTabHeader title="Settings" header={collapse.header} back={{ fallbackHref: "/you" }} />
  const { preference, setPreference } = useThemePreference()
  const queryClient = useQueryClient()
  const [preferences, setPreferences] = useState<NotificationPreferences>(
    DEFAULT_NOTIFICATION_PREFERENCES
  )
  const lastSaved = useRef(preferences)
  const requestGen = useRef<Partial<Record<NotificationPreferenceKey, number>>>({})

  const email = user?.email?.trim().toLowerCase() ?? null

  // Shares the ["athletes"] / ["notification-preferences"] cache with the
  // roster screens and you/index.tsx.
  const {
    data: athletes = [],
    isPending: athletesPending,
    error: athletesError,
  } = useQuery({
    queryKey: ["athletes"],
    queryFn: () => api.listAthletes(),
    enabled: Boolean(email),
  })
  const match = useMemo(
    () =>
      email
        ? athletes.find((a) => a.user?.email?.trim().toLowerCase() === email)
        : undefined,
    [athletes, email]
  )
  const { data: prefRes, isPending: prefsPending } = useQuery({
    queryKey: ["notification-preferences"],
    queryFn: () => api.getNotificationPreferences(),
  })

  const pageLoading =
    (Boolean(email) && athletesPending) ||
    prefsPending
  const error = athletesError instanceof Error ? athletesError.message : null

  useEffect(() => {
    if (prefRes?.preferences) {
      const next = { ...DEFAULT_NOTIFICATION_PREFERENCES, ...prefRes.preferences }
      lastSaved.current = next
      setPreferences(next)
    }
  }, [prefRes])

  if (!loading && !user) return <Redirect href="/sign-in" />
  if (!user) return null

  function togglePreference(
    key: NotificationPreferenceKey,
    value: boolean
  ) {
    setPreferences((prev) => ({ ...prev, [key]: value }))
    const gen = (requestGen.current[key] ?? 0) + 1
    requestGen.current[key] = gen

    void (async () => {
      try {
        const res = await api.updateNotificationPreferences({ [key]: value })
        if (requestGen.current[key] !== gen) return
        lastSaved.current = {
          ...lastSaved.current,
          [key]: res.preferences[key],
        }
        queryClient.setQueryData(["notification-preferences"], res)
      } catch (err) {
        if (requestGen.current[key] !== gen) return
        setPreferences((prev) => ({
          ...prev,
          [key]: lastSaved.current[key],
        }))
        Alert.alert(
          "Could not update preference",
          err instanceof Error ? err.message : "Something went wrong"
        )
      }
    })()
  }

  // Same rule as web Settings: athlete toggles for anyone with an Athlete record.
  const viewer: NotificationSettingsViewer = {
    role: user.role,
    hasAthleteRecord: Boolean(match),
  }

  return (
    <Screen style={{ paddingBottom: 0, paddingTop: 0 }}>
      <AnimatedScrollView {...collapse.scrollProps} contentContainerStyle={{ paddingBottom: tabBarPad, paddingTop: collapse.paddingTop }}>
        {error ? <ErrorBlock message={error} /> : null}

        <GroupLabel>Account</GroupLabel>
        <Panel>
          <ProfilePictureSettings
            detail={[
              user.staffTitle ? STAFF_TITLE_LABELS[user.staffTitle] : formatRoleLabel(user.role),
              user.email,
            ]
              .filter(Boolean)
              .join(" · ")}
          />
        </Panel>

        <GroupLabel style={styles.label}>Appearance</GroupLabel>
        <TextToggle
          options={THEMES}
          value={preference}
          onChange={(value) => void setPreference(value)}
        />

        <GroupLabel style={styles.label}>Notifications</GroupLabel>
        <Panel>
          <PushNotificationsRow />
          {pageLoading
            ? ["52%", "44%", "60%", "48%"].map((width, index) => (
                <View key={index} style={[styles.skeletonRow, { borderTopColor: c.borderSecondary }]}>
                  <View style={{ flex: 1, gap: 7 }}>
                    <Skeleton style={{ height: 14, width: width as `${number}%` }} />
                    <Skeleton style={{ height: 11, width: "75%" }} />
                  </View>
                  <Skeleton style={{ borderRadius: 15, height: 30, width: 50 }} />
                </View>
              ))
            : visibleNotificationPreferences(NOTIFICATION_PREFERENCE_META, viewer).map((item) => (
                <PanelRow
                  key={item.key}
                  title={item.label}
                  subtitle={notificationPreferenceDescription(item, viewer)}
                  right={
                    <Switch
                      accessibilityLabel={item.label}
                      value={Boolean(preferences[item.key])}
                      onValueChange={(value) => togglePreference(item.key, value)}
                      trackColor={{ false: c.switchTrack, true: c.primary }}
                      thumbColor={c.switchThumb}
                    />
                  }
                />
              ))}
        </Panel>
      </AnimatedScrollView>
      {pageHeader}
    </Screen>
  )
}

const THEMES: ReadonlyArray<{ value: ThemePreference; label: string }> = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
]

const styles = StyleSheet.create({
  label: { marginTop: spacing.lg },
  skeletonRow: {
    alignItems: "center",
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    gap: spacing.md,
    minHeight: 64,
    paddingHorizontal: spacing.sm,
  },
})
