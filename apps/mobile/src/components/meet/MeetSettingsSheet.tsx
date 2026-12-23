import { useState } from "react"
import { Alert, View } from "react-native"
import {
  coerceScoringTable,
  DEFAULT_INDIVIDUAL_POINTS,
  DEFAULT_RELAY_POINTS,
  doubledScoringValues,
  formatScoringValues,
  parseScoringValues,
  scoringTextMatches,
} from "@swimbuzz/shared"
import { BottomSheet, Button, Muted, TextField } from "@swimbuzz/ui"
import { spacing } from "@swimbuzz/tokens"
import { api } from "../../lib/api"

/** Staff: the meet's points by place (its other settings are switches in the page's menu). */
export function MeetSettingsSheet({
  meetId,
  scoringTable,
  onClose,
  onSaved,
}: {
  meetId: string
  scoringTable: unknown
  onClose: () => void
  onSaved: () => Promise<unknown>
}) {
  // Points by place, as written ("20, 17, 16"), for individual events and relays.
  const [individual, setIndividual] = useState(() => formatScoringValues(coerceScoringTable(scoringTable)?.individual))
  const [relay, setRelay] = useState(() => formatScoringValues(coerceScoringTable(scoringTable)?.relay))
  const [savingPoints, setSavingPoints] = useState(false)

  const parsed = parseScoringValues(individual)
  const doubled = parsed?.length ? doubledScoringValues(parsed) : null
  const individualIsDefault = scoringTextMatches(individual, DEFAULT_INDIVIDUAL_POINTS)
  const relayIsDoubled = scoringTextMatches(relay, doubled)

  async function savePoints() {
    setSavingPoints(true)
    try {
      await api.updateMeet(meetId, { scoringIndividual: individual, scoringRelay: relay })
      await onSaved()
      onClose()
    } catch (err) {
      Alert.alert("Could not save scoring", err instanceof Error ? err.message : "Something went wrong")
      setSavingPoints(false)
    }
  }

  return (
    <BottomSheet visible dismissible={!savingPoints} onClose={onClose} title="Points by place">
        <Muted style={{ marginBottom: spacing.sm }}>
          Used to score finals and timed finals when the results don&apos;t list points.
        </Muted>
        <TextField
          label="Individual points by place"
          value={individual}
          onChangeText={setIndividual}
          placeholder={formatScoringValues(DEFAULT_INDIVIDUAL_POINTS)}
          keyboardType="numbers-and-punctuation"
          clearButtonMode="while-editing"
        />
        <TextField
          label="Relay points by place"
          value={relay}
          onChangeText={setRelay}
          placeholder={formatScoringValues(doubled ?? DEFAULT_RELAY_POINTS)}
          keyboardType="numbers-and-punctuation"
          clearButtonMode="while-editing"
        />
        <View style={{ gap: spacing.xs }}>
          {/* Each fills only its own row, and is gone once the row already holds what it fills. */}
          {individualIsDefault ? null : (
            <Button
              label="Use default individual points"
              variant="secondary"
              onPress={() => setIndividual(formatScoringValues(DEFAULT_INDIVIDUAL_POINTS))}
            />
          )}
          {doubled && !relayIsDoubled ? (
            <Button
              label="Double individual for relays"
              variant="secondary"
              onPress={() => setRelay(formatScoringValues(doubled))}
            />
          ) : null}
          <Button label="Save scoring" loading={savingPoints} onPress={() => void savePoints()} />
        </View>
    </BottomSheet>
  )
}
