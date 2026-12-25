import { TabChromeStack } from "../../../src/components/TabChromeStack"

export const unstable_settings = {
  anchor: "index",
}

export default function MeetsStackLayout() {
  return (
    <TabChromeStack
      backScreens={[
        { name: "[id]", fallbackHref: "/meets" },
        { name: "new", title: "New meet", fallbackHref: "/meets", fixedHeader: true },
        { name: "edit", title: "Edit meet", fallbackHref: "/meets", fixedHeader: true },
        { name: "relays/[id]", fallbackHref: "/meets" },
        { name: "signup/[id]", fallbackHref: "/meets" },
        { name: "run/[id]", fallbackHref: "/meets" },
        { name: "time/[id]", fallbackHref: "/meets" },
      ]}
    />
  )
}
