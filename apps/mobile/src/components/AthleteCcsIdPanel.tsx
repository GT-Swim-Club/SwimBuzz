import { useState } from "react"
import { StyleSheet, Text, View } from "react-native"
import { CCS_ID_LENGTH, isCcsId } from "@swimbuzz/shared"
import { spacing } from "@swimbuzz/tokens"
import { BottomSheet, Button, SheetPresence, TextField, usePalette } from "@swimbuzz/ui"
import { GroupLabel, Panel, PanelRow } from "./Panel"

/** Staff: the athlete's College Club Swimming ID, which meet entries need. Tap to edit. */
export function AthleteCcsIdPanel({
  ccsId,
  saving,
  onSave,
}: {
  ccsId: string | null
  saving: boolean
  /** Null clears it. Resolves true once saved. */
  onSave: (ccsId: string | null) => Promise<boolean>
}) {
  const c = usePalette()
  const [draft, setDraft] = useState<string | null>(null)

  return (
    <View style={styles.wrap}>
      <GroupLabel>College Club Swimming</GroupLabel>
      <Panel>
        <PanelRow
          first
          title="CCS ID"
          right={
            <Text style={[styles.value, { color: ccsId ? c.textSecondary : c.textQuaternary }]}>
              {ccsId ?? "Not set"}
            </Text>
          }
          onPress={() => setDraft(ccsId ?? "")}
        />
      </Panel>
      <SheetPresence open={draft !== null}>
        <BottomSheet visible dismissible={!saving} onClose={() => setDraft(null)} title="CCS ID">
          <TextField
            label="5 digits, including any leading zeros"
            value={draft ?? ""}
            onChangeText={(text) => setDraft(text.replace(/\D/g, "").slice(0, CCS_ID_LENGTH))}
            placeholder="01234"
            keyboardType="number-pad"
            maxLength={CCS_ID_LENGTH}
            editable={!saving}
          />
          <Button
            label="Save"
            loading={saving}
            // Blank clears a stored ID.
            disabled={draft === null || draft === (ccsId ?? "") || (draft !== "" && !isCcsId(draft))}
            onPress={() => {
              if (draft === null) return
              void onSave(draft || null).then((saved) => {
                if (saved) setDraft(null)
              })
            }}
          />
        </BottomSheet>
      </SheetPresence>
    </View>
  )
}

const styles = StyleSheet.create({
  value: { fontSize: 15, fontVariant: ["tabular-nums"] },
  wrap: { marginTop: spacing.lg },
})
