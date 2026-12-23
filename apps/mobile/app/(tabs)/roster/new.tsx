import { useState } from "react"
import { Alert } from "react-native"
import { useRouter } from "expo-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Button, Screen, ScrollView } from "@swimbuzz/ui"
import { defaultSeason, formatSeasonLabel, latestSeason } from "@swimbuzz/shared"
import { spacing } from "@swimbuzz/tokens"
import { api } from "../../../src/lib/api"
import { usePushedHeaderInsets } from "../../../src/lib/pushed-header"
import { useTabBarScrollPadding } from "../../../src/lib/tab-bar"
import { FormGroup, FormInputRow, FormRow } from "../../../src/components/FormRows"
import { choiceSection } from "../../../src/components/HeaderMenu"
import { SwimCloudIdsField, useSwimCloudIdsField } from "../../../src/components/SwimCloudIdsField"
import { TextToggle } from "../../../src/components/TextToggle"

type Gender = "M" | "F"

const GENDERS: ReadonlyArray<{ value: Gender; label: string }> = [
  { value: "F", label: "Women" },
  { value: "M", label: "Men" },
]

export default function NewAthleteScreen() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const tabBarPad = useTabBarScrollPadding()
  const headerInsets = usePushedHeaderInsets()
  const [firstName, setFirstName] = useState("")
  const [lastName, setLastName] = useState("")
  const [email, setEmail] = useState("")
  const [gender, setGender] = useState<Gender>("M")
  const [seasonChoice, setSeasonChoice] = useState<string | null>(null)
  const swimCloud = useSwimCloudIdsField()
  const [saving, setSaving] = useState(false)

  const { data: listed = [] } = useQuery({ queryKey: ["seasons"], queryFn: () => api.listSeasons() })
  // The newest season stays on offer before anyone is on its roster.
  const seasons = [...new Set([...listed, latestSeason()])].sort().reverse()
  const season = seasonChoice ?? defaultSeason(listed) ?? latestSeason()

  async function onCreate() {
    if (!swimCloud.valid) {
      Alert.alert("Check SwimCloud IDs", "Fix the SwimCloud IDs before adding the athlete.")
      return
    }
    setSaving(true)
    try {
      const em = email.trim().toLowerCase()
      const body: Record<string, unknown> = {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        // Optional: the API gives an athlete without one a placeholder.
        ...(em ? { email: em } : {}),
        gender,
        seasons: [season],
      }
      if (swimCloud.allIds.length > 0) body.swimCloudIds = swimCloud.allIds

      const athlete = (await api.createAthlete(body)) as { id?: string }
      void queryClient.invalidateQueries({ queryKey: ["athletes"] })
      router.replace(athlete?.id ? `/roster/${athlete.id}` : "/roster")
    } catch (err) {
      Alert.alert("Could not add athlete", err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Screen style={{ paddingBottom: 0, paddingTop: 0 }}>
      <ScrollView
        {...headerInsets.scrollProps}
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: spacing.md, paddingBottom: tabBarPad, paddingTop: spacing.xs }}
      >
        <FormGroup flush>
          <FormInputRow
            first
            icon="user"
            label="First name"
            value={firstName}
            onChangeText={setFirstName}
            placeholder="Required"
            autoCapitalize="words"
            autoCorrect={false}
          />
          <FormInputRow
            label="Last name"
            value={lastName}
            onChangeText={setLastName}
            placeholder="Required"
            autoCapitalize="words"
            autoCorrect={false}
          />
          <FormInputRow
            icon="mail"
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            placeholder="name@gatech.edu"
          />
        </FormGroup>
        <FormGroup flush>
          <FormRow first icon="roster" label="Team">
            <TextToggle options={GENDERS} value={gender} onChange={setGender} style={{ alignSelf: "center", width: 170 }} />
          </FormRow>
          <FormRow
            icon="calendar"
            label="Season"
            value={formatSeasonLabel(season)}
            menu={[
              choiceSection(
                seasons.map((s) => ({ value: s, label: formatSeasonLabel(s) })),
                season,
                setSeasonChoice
              ),
            ]}
          />
        </FormGroup>
        <SwimCloudIdsField field={swimCloud} label="SwimCloud (optional)" />
        <Button
          label="Add athlete"
          loading={saving}
          disabled={!firstName.trim() || !lastName.trim()}
          onPress={() => void onCreate()}
        />
      </ScrollView>
    </Screen>
  )
}
