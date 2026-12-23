import { useLocalSearchParams } from "expo-router"
import { PracticeEditorScreen } from "../src/components/practices/editor/PracticeEditorScreen"

/** Full-screen practice editor over the tabs: `/practice-editor` (new) or `?id=` (edit). */
export default function PracticeEditorRoute() {
  const { id } = useLocalSearchParams<{ id?: string }>()
  return <PracticeEditorScreen practiceId={typeof id === "string" && id ? id : null} />
}
