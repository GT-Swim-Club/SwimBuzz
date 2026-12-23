import { Redirect } from "expo-router"

/** Old route: new practices open the full-screen editor. */
export default function NewPracticeRedirect() {
  return <Redirect href="/practice-editor" />
}
