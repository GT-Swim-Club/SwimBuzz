import { Redirect, useRouter } from "expo-router"
import { useMemo } from "react"
import { Alert, Linking, StyleSheet, Text, View } from "react-native"
import { useQuery } from "@tanstack/react-query"
import { formatRoleLabel, STAFF_TITLE_LABELS, type IconName } from "@swimbuzz/shared"
import { Screen, Skeleton, usePalette } from "@swimbuzz/ui"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { api } from "../../../src/lib/api"
import { useAuth } from "../../../src/lib/auth"
import { useTabBarScrollPadding } from "../../../src/lib/tab-bar"
import { Icon } from "../../../src/components/Icon"
import {
  AnimatedScrollView,
  CollapsingTabHeader,
  useCollapsingHeader,
} from "../../../src/components/CollapsingTabHeader"
import { Panel, PanelRow } from "../../../src/components/Panel"
import { StaffBadge } from "../../../src/components/StaffBadge"
import { UserAvatar } from "../../../src/components/UserAvatar"

type MenuItem = {
  title: string
  icon: IconName
  onPress: () => void
}

export default function YouScreen() {
  const { user, loading, signOut } = useAuth()
  const router = useRouter()
  const c = usePalette()
  const styles = useMemo(() => makeYouStyles(c), [c])
  const tabBarPad = useTabBarScrollPadding()
  const collapse = useCollapsingHeader()
  const email = user?.email?.trim().toLowerCase() ?? null

  // Shares the ["athletes"] / ["athlete", id] cache with the roster screens —
  // if the roster was already loaded, this resolves instantly.
  const { data: athletes = [], isPending: athletesPending } = useQuery({
    queryKey: ["athletes"],
    queryFn: () => api.listAthletes(),
    enabled: Boolean(email),
  })
  const match = useMemo(
    () =>
      email
        ? athletes.find((athlete) => athlete.user?.email?.trim().toLowerCase() === email)
        : undefined,
    [athletes, email]
  )
  const { data: athleteDetail, isPending: detailPending } = useQuery({
    queryKey: ["athlete", match?.id],
    queryFn: () => api.getAthlete(match!.id),
    enabled: Boolean(match?.id),
  })

  const athleteId = match ? (match.slug ?? match.id) : null
  // Main SwimCloud profile first.
  const swimCloudIds = athleteDetail?.swimCloudIds ?? []

  const profileReady = !user
    ? false
    : !email
      ? true
      : !athletesPending && (!match || !detailPending)

  async function handleSignOut() {
    Alert.alert(
      "Sign Out",
      "Are you sure you want to sign out of SwimBuzz?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Sign Out",
          style: "destructive",
          onPress: async () => {
            await signOut()
            router.replace("/sign-in")
          },
        },
      ]
    )
  }

  if (!loading && !user) return <Redirect href="/sign-in" />
  if (loading || !user || !profileReady) {
    return (
      <Screen style={{ paddingBottom: 0, paddingTop: 0 }}>
        <View style={{ paddingTop: collapse.progressViewOffset }}>
          <View accessibilityLabel="Loading your account" style={styles.account}>
            <Skeleton style={{ borderRadius: 38, height: 76, width: 76 }} />
            <Skeleton style={{ height: 22, marginTop: spacing.sm, width: 150 }} />
            <Skeleton style={{ height: 14, marginTop: 8, width: 210 }} />
          </View>
          <Panel>
            {["34%", "42%", "30%"].map((width, index) => (
              <View key={index} style={styles.skeletonRow}>
                <Skeleton style={{ height: 20, width: 20 }} />
                <Skeleton style={{ height: 15, width: width as `${number}%` }} />
              </View>
            ))}
          </Panel>
        </View>
        <CollapsingTabHeader title="You" header={collapse.header} alerts />
      </Screen>
    )
  }

  const items: MenuItem[] = [
    ...(athleteId
      ? [
          {
            title: "Profile",
            icon: "user" as const,
            onPress: () => router.push(`/roster/${athleteId}`),
          },
        ]
      : []),
    ...swimCloudIds.map((id, index) => ({
      title: index ? `SwimCloud ${index + 1}` : "SwimCloud",
      icon: "externalLink" as const,
      onPress: () => {
        void Linking.openURL(`https://www.swimcloud.com/swimmer/${id}/`)
      },
    })),
    {
      title: "Settings",
      icon: "settings",
      onPress: () => router.push("/settings"),
    },
  ]

  const role = user.staffTitle ? STAFF_TITLE_LABELS[user.staffTitle] : formatRoleLabel(user.role)

  return (
    <Screen style={{ paddingBottom: 0, paddingTop: 0 }}>
      <AnimatedScrollView
        {...collapse.scrollProps}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{ paddingBottom: tabBarPad, paddingTop: collapse.paddingTop }}
      >
        <View style={styles.account}>
          <UserAvatar image={user.image} name={user.name} email={user.email} size={76} />
          <View style={styles.nameLine}>
            <Text numberOfLines={1} style={styles.name}>
              {user.name || "Account"}
            </Text>
            {user.staffTitle ? <StaffBadge title={user.staffTitle} size={18} /> : null}
          </View>
          <Text numberOfLines={1} style={styles.meta}>
            {[role, user.email].filter(Boolean).join(" · ")}
          </Text>
        </View>

        <Panel>
          {items.map((item, index) => (
            <PanelRow
              key={item.title}
              first={index === 0}
              left={<Icon color={c.textSecondary} name={item.icon} size={20} />}
              title={item.title}
              onPress={item.onPress}
            />
          ))}
        </Panel>

        <Panel style={styles.signOut}>
          <PanelRow
            first
            left={<Icon color={c.textSecondary} name="logOut" size={20} />}
            title="Sign Out"
            chevron={false}
            onPress={() => void handleSignOut()}
          />
        </Panel>
      </AnimatedScrollView>
      <CollapsingTabHeader title="You" header={collapse.header} alerts />
    </Screen>
  )
}

function makeYouStyles(c: ColorPalette) {
  return StyleSheet.create({
    account: { alignItems: "center", marginBottom: spacing.lg, marginTop: spacing.sm },
    nameLine: { alignItems: "center", flexDirection: "row", gap: 6, marginTop: spacing.sm },
    name: { color: c.text, flexShrink: 1, fontSize: 22, fontWeight: "700", letterSpacing: -0.3 },
    meta: { color: c.textSecondary, fontSize: 14, marginTop: 2 },
    skeletonRow: { alignItems: "center", flexDirection: "row", gap: spacing.sm, height: 56, paddingHorizontal: spacing.sm },
    signOut: { marginTop: spacing.md },
  })
}
