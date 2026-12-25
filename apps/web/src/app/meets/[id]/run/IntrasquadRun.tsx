"use client"

import { useEffect, useState, useSyncExternalStore } from "react"
import { AppIcon } from "@/components/ui/AppIcon"
import { FormError } from "@/components/ui/FormFields"
import { SegmentedToggle, segmentedOptionClass } from "@/components/ui/SegmentedToggle"
import { useDontReloadWhileBusy } from "@/lib/use-dont-reload"
import type { IntrasquadCommand, IntrasquadState } from "@swimbuzz/shared"
import { doneSteps, nextStep, RUN_TABS, RunSession, type RunTab } from "@swimbuzz/shared/intrasquad"
import EntriesTab from "./EntriesTab"
import EventsTab from "./EventsTab"
import HeatsTab from "./HeatsTab"
import RelaysTab from "./RelaysTab"
import ResultsTab from "./ResultsTab"
import TeamsTab from "./TeamsTab"
import { buildLineup } from "./build-relays"

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init).catch(() => {
    throw new Error("Couldn't save. Check your connection.")
  })
  const body = await res.json().catch(() => undefined)
  if (!res.ok || body === undefined) throw new Error(body?.error ?? "Couldn't save. Try again.")
  return body as T
}

function openSession(initial: IntrasquadState) {
  const url = `/api/meets/${initial.meetId}/intrasquad`
  return new RunSession(initial, {
    send: (command: IntrasquadCommand) =>
      request(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command) }),
    poll: (version) => request(`${url}?version=${version}`),
    buildLineup,
  })
}

export default function IntrasquadRun({ initial, initialTab }: { initial: IntrasquadState; initialTab: RunTab | null }) {
  const [session] = useState(() => openSession(initial))
  const { state, pending, saving, error, buildingRelays } = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot)
  const [tab, setTab] = useState<RunTab>(initialTab ?? nextStep(initial))
  useDontReloadWhileBusy(saving)

  // Times come in from timers during the meet; before it, sign-ups.
  const every = state.heatSheetFinal && state.settings.phoneTiming ? 4000 : 15_000
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void session.poll()
    }, every)
    return () => clearInterval(timer)
  }, [session, every])

  function choose(next: RunTab) {
    setTab(next)
    session.setError(null)
    window.history.replaceState(null, "", `${window.location.pathname}?tab=${next}`)
  }

  const props = { state, run: session.run, pending, saving, error, goTo: choose, buildRelays: session.buildRelays, buildingRelays }
  const done = doneSteps(state)
  return (
    <div className="flex flex-col gap-4">
      <div className="-mx-1 overflow-x-auto px-1">
        <SegmentedToggle
          selectedIndex={RUN_TABS.findIndex((t) => t.value === tab)}
          className="rounded-lg border border-border bg-background"
        >
          {RUN_TABS.map((t) => (
            <button key={t.value} type="button" role="tab" aria-selected={t.value === tab} onClick={() => choose(t.value)} className={`${segmentedOptionClass} max-sm:!px-[2.1vw] max-sm:!text-[13px]`}>
              {t.label}
              {done.has(t.value) ? (
                <>
                  {/* No room for it on a phone, where the tabs already fill the width. */}
                  <AppIcon name="check" className="h-3.5 w-3.5 shrink-0 text-success-text max-sm:hidden" strokeWidth={2.5} />
                  <span className="sr-only">(done)</span>
                </>
              ) : null}
            </button>
          ))}
        </SegmentedToggle>
      </div>
      <FormError>{error}</FormError>
      {tab === "events" ? <EventsTab {...props} /> : null}
      {tab === "entries" ? <EntriesTab {...props} /> : null}
      {tab === "teams" ? <TeamsTab {...props} /> : null}
      {tab === "relays" ? <RelaysTab {...props} /> : null}
      {tab === "heats" ? <HeatsTab {...props} /> : null}
      {tab === "results" ? <ResultsTab {...props} /> : null}
    </div>
  )
}
