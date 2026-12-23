import { TabChromeStack } from "../../../src/components/TabChromeStack"

export const unstable_settings = {
  anchor: "index",
}

export default function PracticesStackLayout() {
  return (
    <TabChromeStack
      backScreens={[
        { name: "[id]", fallbackHref: "/practices" },
        { name: "new", title: "New practice", fallbackHref: "/practices", fixedHeader: true },
        { name: "attendance", fallbackHref: "/practices" },
      ]}
    />
  )
}
