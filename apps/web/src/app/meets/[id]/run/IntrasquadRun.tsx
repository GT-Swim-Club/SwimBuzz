"use client"

import { useCallback, useRef, useState } from "react"
import { AppIcon } from "@/components/ui/AppIcon"
import { FormError } from "@/components/ui/FormFields"
import { SegmentedToggle, segmentedOptionClass } from "@/components/ui/SegmentedToggle"
import { applyCommand } from "@/lib/intrasquad/apply"
import { useDontReloadWhileBusy } from "@/lib/use-dont-reload"
import type { IntrasquadCommand, IntrasquadState } from "@swimbuzz/shared"
import EntriesTab from "./EntriesTab"
import EventsTab from "./EventsTab"
import HeatsTab from "./HeatsTab"
import RelaysTab from "./RelaysTab"
import ResultsTab from "./ResultsTab"
import TeamsTab from "./TeamsTab"
import { buildMissingRelays } from "./build-relays"
import { doneSteps, nextStep } from "./steps"
import { RUN_TABS, type RunTab } from "./tabs"

const CHANGES_RELAYS = new Set<IntrasquadCommand["type"]>(["balance", "setTeams", "scratch", "removeSwimmer"])

export default function IntrasquadRun({ initial, initialTab }: { initial: IntrasquadState; initialTab: RunTab | null }) {
  const [state, setState] = useState(initial)
  const [tab, setTab] = useState<RunTab>(initialTab ?? nextStep(initial))
  const [error, setError] = useState<string | null>(null)
  const [waiting, setWaiting] = useState(0)
  const [saving, setSaving] = useState(0)
  useDontReloadWhileBusy(saving > 0)
  // Commands go one at a time, so each answer is the newest state.
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  /** The meet as last saved, and the commands still on their way, shown as if they were too. */
  const saved = useRef(initial)
  const sending = useRef<IntrasquadCommand[]>([])
  const latest = useRef(initial)

  const show = useCallback(() => {
    latest.current = sending.current.reduce((shown, command) => applyCommand(shown, command) ?? shown, saved.current)
    setState(latest.current)
  }, [])

  /** Send a command after those before it. Resolves at once when it can be shown before it's saved. */
  const send = useCallback(
    (command: IntrasquadCommand): Promise<boolean> => {
      const instant = applyCommand(latest.current, command) != null
      setError(null)
      setSaving((n) => n + 1)
      if (!instant) setWaiting((n) => n + 1)
      sending.current = [...sending.current, command]
      if (instant) show()
      const result = queue.current.then(async () => {
        try {
          const res = await fetch(`/api/meets/${initial.meetId}/intrasquad`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(command),
          })
          const body = await res.json().catch(() => null)
          if (!res.ok || !body) throw new Error(body?.error ?? "Couldn't save. Try again.")
          saved.current = body as IntrasquadState
          return true
        } catch (err) {
          setError(err instanceof TypeError ? "Couldn't save. Check your connection." : (err as Error).message)
          return false
        } finally {
          sending.current = sending.current.filter((c) => c !== command)
          show()
          setSaving((n) => n - 1)
          if (!instant) setWaiting((n) => n - 1)
        }
      })
      queue.current = result
      return instant ? Promise.resolve(true) : result
    },
    [initial.meetId, show]
  )

  const [buildingRelays, setBuildingRelays] = useState(false)
  const building = useRef<Promise<string | null> | null>(null)
  // The teams changed while relays were being built: build again from how they are now.
  const again = useRef(false)

  const buildRelays = useCallback((): Promise<string | null> => {
    if (building.current) {
      again.current = true
      return building.current
    }
    const work = (async () => {
      let error: string | null = null
      do {
        again.current = false
        const built = await buildMissingRelays(latest.current)
        error = built.error
        if (!again.current && built.sets.length > 0) await send({ type: "saveRelays", sets: built.sets })
      } while (again.current)
      return error
    })().finally(() => {
      building.current = null
      setBuildingRelays(false)
    })
    building.current = work
    setBuildingRelays(true)
    return work
  }, [send])

  const run = useCallback(
    async (command: IntrasquadCommand): Promise<boolean> => {
      const done = await send(command)
      // Relays go with the teams: whichever lost a swimmer are built again.
      if (done && CHANGES_RELAYS.has(command.type) && !latest.current.heatSheetFinal) {
        const built = buildRelays()
        if (command.type === "balance") await built
      }
      return done
    },
    [send, buildRelays]
  )

  function choose(next: RunTab) {
    setTab(next)
    setError(null)
    window.history.replaceState(null, "", `${window.location.pathname}?tab=${next}`)
  }

  const props = { state, run, pending: waiting > 0, saving: saving > 0, error, goTo: choose, buildRelays, buildingRelays }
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
