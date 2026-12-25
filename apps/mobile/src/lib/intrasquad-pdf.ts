import { File, Paths } from "expo-file-system"
import { meetFileName } from "@swimbuzz/shared"
import { API_URL, getAccessToken } from "./api"

export type IntrasquadSheet = "psych" | "heats" | "timers" | "results"

export const INTRASQUAD_SHEETS: Record<IntrasquadSheet, string> = {
  psych: "Psych Sheet",
  heats: "Heat Sheet",
  timers: "Timer Sheets",
  results: "Results",
}

/** One of an intrasquad's printouts, saved to the cache under its name so it can be shown and shared. */
export async function intrasquadPdfFile(meetId: string, meetName: string, kind: IntrasquadSheet): Promise<File> {
  const token = await getAccessToken()
  const res = await fetch(`${API_URL}/api/meets/${encodeURIComponent(meetId)}/intrasquad/pdf?kind=${kind}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  if (!res.ok) throw new Error(`Couldn't open the ${INTRASQUAD_SHEETS[kind].toLowerCase()}`)
  const bytes = new Uint8Array(await res.arrayBuffer())
  const file = new File(Paths.cache, meetFileName(INTRASQUAD_SHEETS[kind], meetName, "pdf"))
  if (file.exists) file.delete()
  await file.write(bytes)
  return file
}
