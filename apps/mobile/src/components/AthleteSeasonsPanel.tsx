import { useState } from "react"
import { StyleSheet, Text, View } from "react-native"
import { formatAcademicYear, formatSeasonLabel, MAX_ACADEMIC_YEAR_LENGTH } from "@swimbuzz/shared"
import { spacing } from "@swimbuzz/tokens"
import { BottomSheet, Button, SheetPresence, TextField, usePalette } from "@swimbuzz/ui"
import { NativeMenu } from "./HeaderMenu"
import { Icon } from "./Icon"
import { GroupLabel, Panel, PanelRow } from "./Panel"

const YEARS = ["1", "2", "3", "4", "5", "Masters", "PhD"]

/**
 * Staff: the athlete's academic year in each season they're on, newest first. Each row is a
 * drop-down of the usual years; "Other…" takes anything else ("SO").
 */
export function AthleteSeasonsPanel({
  seasons,
  yearBySeason,
  saving,
  onSave,
}: {
  seasons: string[]
  yearBySeason: Record<string, string>
  saving: boolean
  /** Null clears the season's year. Resolves true once saved. */
  onSave: (season: string, year: string | null) => Promise<boolean>
}) {
  const c = usePalette()
  const [other, setOther] = useState<{ season: string; text: string } | null>(null)
  // "2025-2026" labels sort chronologically as strings.
  const ordered = [...seasons].sort().reverse()

  return (
    <View>
      <GroupLabel>Year by season</GroupLabel>
      <Panel>
        {ordered.map((season, index) => {
          const year = yearBySeason[season] || null
          const label = year ? formatAcademicYear(year) : null
          const usual = YEARS.some((option) => formatAcademicYear(option) === label)
          return (
            <NativeMenu
              key={season}
              label={`${formatSeasonLabel(season)}: ${label ?? "no year"}`}
              sections={[
                {
                  items: [
                    ...(year && !usual ? [{ label: label!, selected: true, onPress: () => {} }] : []),
                    ...YEARS.map((option) => ({
                      label: formatAcademicYear(option),
                      selected: formatAcademicYear(option) === label,
                      disabled: saving,
                      onPress: () => {
                        if (formatAcademicYear(option) !== label) void onSave(season, option)
                      },
                    })),
                  ],
                },
                {
                  items: [
                    {
                      label: "Other…",
                      symbol: "pencil",
                      disabled: saving,
                      onPress: () => setOther({ season, text: usual ? "" : (year ?? "") }),
                    },
                    ...(year
                      ? [
                          {
                            label: "Clear",
                            symbol: "xmark",
                            disabled: saving,
                            onPress: () => void onSave(season, null),
                          },
                        ]
                      : []),
                  ],
                },
              ]}
            >
              <PanelRow
                first={index === 0}
                title={formatSeasonLabel(season)}
                right={
                  <View style={styles.end}>
                    <Text style={[styles.year, { color: label ? c.textSecondary : c.textQuaternary }]}>
                      {label ?? "Not set"}
                    </Text>
                    <Icon name="chevronsUpDown" size={14} color={c.textQuaternary} />
                  </View>
                }
              />
            </NativeMenu>
          )
        })}
      </Panel>
      <SheetPresence open={other !== null}>
        <BottomSheet
          visible
          dismissible={!saving}
          onClose={() => setOther(null)}
          title={other ? `Year in ${formatSeasonLabel(other.season)}` : undefined}
        >
          <TextField
            label="Academic year"
            value={other?.text ?? ""}
            onChangeText={(text) => setOther((prev) => (prev ? { ...prev, text } : prev))}
            placeholder="SO"
            maxLength={MAX_ACADEMIC_YEAR_LENGTH}
            autoCapitalize="words"
            editable={!saving}
          />
          <Button
            label="Save"
            loading={saving}
            disabled={!other?.text.trim()}
            onPress={() => {
              if (!other) return
              void onSave(other.season, other.text.trim()).then((saved) => {
                if (saved) setOther(null)
              })
            }}
          />
        </BottomSheet>
      </SheetPresence>
    </View>
  )
}

const styles = StyleSheet.create({
  end: { alignItems: "center", flexDirection: "row", gap: spacing.xs },
  year: { fontSize: 15 },
})
