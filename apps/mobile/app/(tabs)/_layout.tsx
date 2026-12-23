import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons"
import { Platform } from "react-native"
import { NativeTabs } from "expo-router/native-tabs"
import { usePalette } from "@swimbuzz/ui"
import { useUnseenAlertCount } from "../../src/components/AppHeader"
import { useThemePreference } from "../../src/lib/theme"

/**
 * iOS: NativeTabs would flip each tab's first scroll view back to automatic insets, adding the
 * status bar and tab bar on top of the padding our screens already set (the floating header's
 * inset, useTabBarScrollPadding) — extra gaps, and a screen-filling week that could scroll.
 * Pushed pages draw the same floating header (CollapsingTabHeader with a back button); the forms
 * that keep the native bar opt into automatic insets themselves (usePushedHeaderInsets). Android keeps it:
 * there it's what keeps content above the (non-floating) tab bar.
 */
const MANUAL_INSETS = Platform.OS === "ios"

export default function TabsLayout() {
  const c = usePalette()
  const { colorScheme } = useThemePreference()
  const hasNewAlerts = useUnseenAlertCount() > 0
  return (
    <NativeTabs
      // The selected tab uses the same gold as every other selected state (toggles, chips, the
      // Today pill): --brand-color-accent. c.primary read as a dull mustard on the dark tab bar.
      tintColor={c.accent}
      backgroundColor={c.bgContainer}
      badgeBackgroundColor={c.primary}
      blurEffect={
        colorScheme === "dark" ? "systemChromeMaterialDark" : "systemChromeMaterialLight"
      }
      disableTransparentOnScrollEdge
      minimizeBehavior="automatic"
      labelVisibilityMode="labeled"
    >
      <NativeTabs.Trigger name="practices" disableAutomaticContentInsets={MANUAL_INSETS}>
        <NativeTabs.Trigger.Label>Practices</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: "doc.text", selected: "doc.text.fill" }}
          src={
            <NativeTabs.Trigger.VectorIcon family={MaterialCommunityIcons} name="file-document-outline" />
          }
        />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="meets" disableAutomaticContentInsets={MANUAL_INSETS}>
        <NativeTabs.Trigger.Label>Meets</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: "calendar", selected: "calendar" }}
          src={<NativeTabs.Trigger.VectorIcon family={MaterialCommunityIcons} name="calendar" />}
        />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="roster" disableAutomaticContentInsets={MANUAL_INSETS}>
        <NativeTabs.Trigger.Label>Roster</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: "person.2", selected: "person.2.fill" }}
          src={<NativeTabs.Trigger.VectorIcon family={MaterialCommunityIcons} name="account-group-outline" />}
        />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="nationals" disableAutomaticContentInsets={MANUAL_INSETS}>
        <NativeTabs.Trigger.Label>Nationals</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: "trophy", selected: "trophy.fill" }}
          src={<NativeTabs.Trigger.VectorIcon family={MaterialCommunityIcons} name="trophy-outline" />}
        />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="you" disableAutomaticContentInsets={MANUAL_INSETS}>
        <NativeTabs.Trigger.Label>You</NativeTabs.Trigger.Label>
        {/* A dot while there are new notifications (the bell is on this tab). iOS draws an empty badge
            as a big blob, so there the icon itself carries the dot. */}
        <NativeTabs.Trigger.Badge hidden={!hasNewAlerts || Platform.OS === "ios"} />
        <NativeTabs.Trigger.Icon
          sf={
            hasNewAlerts
              ? { default: "person.crop.circle.badge", selected: "person.crop.circle.badge.fill" }
              : { default: "person.crop.circle", selected: "person.crop.circle.fill" }
          }
          renderingMode={hasNewAlerts ? { default: "original", selected: "template" } : undefined}
          src={<NativeTabs.Trigger.VectorIcon family={MaterialCommunityIcons} name="account-circle-outline" />}
        />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger hidden name="index" />
    </NativeTabs>
  )
}
