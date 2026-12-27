import { Fragment, useMemo, useState } from "react"
import { Alert, StyleSheet, Text, View } from "react-native"
import { Stack, useLocalSearchParams, useRouter } from "expo-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { File } from "expo-file-system"
import { Button, ErrorBlock, Muted, Screen, ScrollView, usePalette } from "@swimbuzz/ui"
import {
  defaultSeason,
  formatSeasonLabel,
  isStaffRole,
  latestSeason,
  ROSTER_CSV_IMPORTS,
  rosterCsvImportHint,
  rosterCsvImportSummary,
  rosterCsvPairingDescription,
  type CsvImportPending,
  type RosterCsvImportKind,
} from "@swimbuzz/shared"
import { spacing, type ColorPalette } from "@swimbuzz/tokens"
import { api } from "../../../src/lib/api"
import { useAuth } from "../../../src/lib/auth"
import { HeaderTitle } from "../../../src/components/AppHeader"
import { FormGroup, FormRow } from "../../../src/components/FormRows"
import { choiceSection } from "../../../src/components/HeaderMenu"
import { usePushedHeaderInsets } from "../../../src/lib/pushed-header"
import { useTabBarScrollPadding } from "../../../src/lib/tab-bar"

/** Android names CSVs either way. */
const CSV_TYPES = ["text/csv", "text/comma-separated-values"]

/** The picker's "leave this name unpaired". */
const UNPAIRED = ""

/**
 * Staff: import CCS IDs, physicals or concussion tests (`kind`) from a CSV, like the web roster's
 * "+" menu. Names the API can't place are paired here before anything is saved.
 */
export default function ImportRosterCsvScreen() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const isStaff = !!user && isStaffRole(user.role)
  const c = usePalette()
  const styles = useMemo(() => makeStyles(c), [c])
  const tabBarPad = useTabBarScrollPadding()
  const headerInsets = usePushedHeaderInsets()
  const params = useLocalSearchParams<{ kind?: string; season?: string }>()
  const kind: RosterCsvImportKind =
    params.kind === "physical" || params.kind === "concussion" ? params.kind : "ccs"
  const copy = ROSTER_CSV_IMPORTS[kind]

  const [file, setFile] = useState<File | null>(null)
  const [seasonChoice, setSeasonChoice] = useState<string | null>(params.season ?? null)
  const [pairing, setPairing] = useState<CsvImportPending | null>(null)
  /** Name in the file → athlete id, or UNPAIRED. */
  const [selections, setSelections] = useState<Record<string, string>>({})
  const [running, setRunning] = useState<"import" | "skip" | null>(null)

  const { data: listed = [] } = useQuery({ queryKey: ["seasons"], queryFn: () => api.listSeasons() })
  // Only seasons with a roster: that's who the file is matched to.
  const season = seasonChoice ?? defaultSeason(listed) ?? latestSeason()

  async function chooseFile() {
    const picked = await File.pickFileAsync({ mimeTypes: CSV_TYPES })
    if (picked.canceled) return
    if (!picked.result.name.toLowerCase().endsWith(".csv")) {
      Alert.alert("Choose a CSV file", "The file's name must end in .csv.")
      return
    }
    setFile(picked.result)
  }

  async function run(action: "import" | "skip") {
    if (!file) return
    const form = new FormData()
    // Expo's fetch reads the file's bytes itself; the types only know web Blobs.
    form.append("file", file as unknown as Blob)
    if (pairing) {
      const nameMappings: Record<string, string> = {}
      const rejectedNames: string[] = []
      for (const { pdfName } of pairing.nameConfirmations) {
        const athleteId = action === "import" ? selections[pdfName] : UNPAIRED
        if (athleteId) nameMappings[pdfName] = athleteId
        else rejectedNames.push(pdfName)
      }
      form.append("nameMappings", JSON.stringify(nameMappings))
      form.append("rejectedNames", JSON.stringify(rejectedNames))
      form.append("paired", "true")
    }

    setRunning(action)
    try {
      const result = await api.importRosterCsv(kind, season, form)
      if (result.pending) {
        setSelections(
          Object.fromEntries(result.nameConfirmations.map((n) => [n.pdfName, n.athleteId ?? UNPAIRED]))
        )
        setPairing(result)
        return
      }
      for (const key of ["athletes", "athlete", "athlete-clearance", "clearance"]) {
        void queryClient.invalidateQueries({ queryKey: [key] })
      }
      Alert.alert("Import finished", rosterCsvImportSummary(result, season), [
        { text: "OK", onPress: () => router.replace("/roster") },
      ])
    } catch (err) {
      Alert.alert("Import failed", err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setRunning(null)
    }
  }

  const pairedCount = pairing
    ? pairing.nameConfirmations.filter(({ pdfName }) => selections[pdfName]).length
    : 0
  const [, plural] = copy.occurrenceNoun

  return (
    <Screen style={{ paddingBottom: 0, paddingTop: 0 }}>
      <Stack.Screen
        options={{ headerTitle: () => <HeaderTitle>{pairing ? "Pair athletes" : copy.itemLabel}</HeaderTitle> }}
      />
      <ScrollView
        // Pairing starts at the top.
        key={pairing ? "pair" : "file"}
        {...headerInsets.scrollProps}
        contentContainerStyle={{ gap: spacing.md, paddingBottom: tabBarPad, paddingTop: spacing.xs }}
      >
        {!isStaff ? (
          <ErrorBlock message="Only coaches and execs can import." />
        ) : pairing ? (
          <>
            <Muted>{rosterCsvPairingDescription(kind, season)}</Muted>
            <FormGroup flush>
              {pairing.nameConfirmations.map(({ pdfName, occurrences }, index) => {
                const athlete = pairing.rosterForPairing.find((a) => a.id === selections[pdfName])
                return (
                  <FormRow
                    key={pdfName}
                    first={index === 0}
                    icon="user"
                    label={occurrences > 1 ? `${pdfName} (${occurrences} ${plural})` : pdfName}
                    value={athlete ? `${athlete.firstName} ${athlete.lastName}` : undefined}
                    placeholder="Unpaired"
                    menu={[
                      choiceSection([{ value: UNPAIRED, label: "Unpaired" }], selections[pdfName], (id) =>
                        setSelections((prev) => ({ ...prev, [pdfName]: id }))
                      ),
                      choiceSection(
                        pairing.rosterForPairing.map((a) => ({
                          value: a.id,
                          label: `${a.firstName} ${a.lastName}`,
                        })),
                        selections[pdfName],
                        (id) => setSelections((prev) => ({ ...prev, [pdfName]: id }))
                      ),
                    ]}
                  />
                )
              })}
            </FormGroup>
            <Button
              label={pairedCount > 0 ? `Import ${pairedCount} paired` : "Import paired"}
              loading={running === "import"}
              disabled={pairedCount === 0 || running !== null}
              onPress={() => void run("import")}
            />
            <Button
              label="Skip"
              variant="secondary"
              loading={running === "skip"}
              disabled={running !== null}
              onPress={() => void run("skip")}
            />
          </>
        ) : (
          <>
            <Muted>{copy.description}</Muted>
            <View style={styles.hint}>
              {rosterCsvImportHint(kind, season).map(([term, detail]) => (
                <Fragment key={term}>
                  <Text style={styles.term}>{term}</Text>
                  <Text style={styles.detail}>{detail}</Text>
                </Fragment>
              ))}
            </View>
            <FormGroup flush>
              <FormRow
                first
                icon="fileSpreadsheet"
                label="File"
                value={file?.name}
                placeholder="Choose CSV"
                onPress={running ? undefined : () => void chooseFile()}
              />
              <FormRow
                icon="calendar"
                label="Season"
                value={formatSeasonLabel(season)}
                menu={[
                  choiceSection(
                    listed.map((s) => ({ value: s, label: formatSeasonLabel(s) })),
                    season,
                    setSeasonChoice
                  ),
                ]}
              />
            </FormGroup>
            <Button
              label="Import"
              loading={running !== null}
              disabled={!file || running !== null}
              onPress={() => void run("import")}
            />
          </>
        )}
      </ScrollView>
    </Screen>
  )
}

function makeStyles(c: ColorPalette) {
  return StyleSheet.create({
    hint: { gap: 2 },
    term: { color: c.text, fontSize: 14, fontWeight: "600" },
    detail: { color: c.textSecondary, fontSize: 14, marginBottom: spacing.xs },
  })
}
