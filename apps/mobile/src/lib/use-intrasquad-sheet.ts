import { useState } from "react"
import { Alert } from "react-native"
import { useQueryClient } from "@tanstack/react-query"
import { intrasquadPdfFile, INTRASQUAD_SHEETS, type IntrasquadSheet } from "./intrasquad-pdf"

/** Open one of an intrasquad's printouts in the file preview: `preview` goes to a FilePreviewModal. */
export function useIntrasquadSheet(meetId: string) {
  const queryClient = useQueryClient()
  const [opening, setOpening] = useState<IntrasquadSheet | null>(null)
  const [shown, setShown] = useState<{ title: string; url: string } | null>(null)

  async function open(kind: IntrasquadSheet) {
    setOpening(kind)
    try {
      const meetName = queryClient.getQueryData<{ name?: string }>(["meet", meetId])?.name ?? "Intrasquad"
      const file = await intrasquadPdfFile(meetId, meetName, kind)
      setShown({ title: INTRASQUAD_SHEETS[kind], url: file.uri })
    } catch (err) {
      Alert.alert("Could not open", err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setOpening(null)
    }
  }

  return {
    open: (kind: IntrasquadSheet) => void open(kind),
    opening,
    preview: { open: shown != null, title: shown?.title ?? "", url: shown?.url ?? "", onClose: () => setShown(null) },
  }
}
