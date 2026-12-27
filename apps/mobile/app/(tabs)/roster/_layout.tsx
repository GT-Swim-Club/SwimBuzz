import { TabChromeStack } from "../../../src/components/TabChromeStack"

export const unstable_settings = {
  anchor: "index",
}

export default function RosterStackLayout() {
  return (
    <TabChromeStack
      backScreens={[
        { name: "[id]", fallbackHref: "/roster" },
        { name: "progression", fallbackHref: "/roster", edgeSwipeBack: true },
        { name: "new", title: "New athlete", fallbackHref: "/roster", fixedHeader: true },
        { name: "import-sheet", title: "Import roster", fallbackHref: "/roster", fixedHeader: true },
        // Names itself after what it imports.
        { name: "import-csv", fallbackHref: "/roster", fixedHeader: true },
        { name: "clearance", fallbackHref: "/roster" },
      ]}
    />
  )
}
