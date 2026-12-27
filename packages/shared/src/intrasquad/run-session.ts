import type { IntrasquadCommand, IntrasquadState } from "../intrasquad"
import { applyCommand } from "./apply"
import { buildMissingRelays, type BuildLineup } from "./relays"

export type RunSnapshot = {
  /** The meet as it will be once everything on its way is saved. */
  state: IntrasquadState
  /** Waiting on a command that can't be shown until it's saved. */
  pending: boolean
  /** Anything still on its way to the server. */
  saving: boolean
  buildingRelays: boolean
  /** Why the last command failed. */
  error: string | null
}

export type RunTransport = {
  /** Send a command; resolves to the whole meet as it now stands, or throws with why not. */
  send: (command: IntrasquadCommand) => Promise<IntrasquadState>
  /** The meet if it has moved on from this version, else null. */
  poll: (version: number) => Promise<IntrasquadState | null>
  buildLineup: BuildLineup
}

const CHANGES_RELAYS = new Set<IntrasquadCommand["type"]>(["balance", "setTeams", "saveSwimmer", "scratch", "removeSwimmer"])

/** Staff running a meet: the state they see and the commands they send. Web and the phone app share it. */
export class RunSession {
  /** As last saved; the commands in `sending` are shown on top. */
  private saved: IntrasquadState
  private sending: IntrasquadCommand[] = []
  // Commands go one at a time, so each answer is the newest state.
  private queue: Promise<unknown> = Promise.resolve()
  private waiting = 0
  private building: Promise<string | null> | null = null
  /** The teams changed while relays were being built: build again from how they are now. */
  private again = false
  private transport: RunTransport
  private listeners = new Set<() => void>()
  private snapshot: RunSnapshot

  constructor(initial: IntrasquadState, transport: RunTransport) {
    this.transport = transport
    this.saved = initial
    this.snapshot = { state: initial, pending: false, saving: false, buildingRelays: false, error: null }
  }

  getSnapshot = () => this.snapshot

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private update(change: Partial<RunSnapshot> = {}) {
    this.snapshot = { ...this.snapshot, pending: this.waiting > 0, saving: this.sending.length > 0, ...change }
    for (const listener of this.listeners) listener()
  }

  private shown = () => this.sending.reduce((state, command) => applyCommand(state, command) ?? state, this.saved)

  setError = (error: string | null) => this.update({ error })

  /** Send a command after those before it. Resolves at once when it can be shown before it's saved. */
  private send(command: IntrasquadCommand): Promise<boolean> {
    const instant = applyCommand(this.snapshot.state, command) != null
    if (!instant) this.waiting += 1
    this.sending = [...this.sending, command]
    this.update({ error: null, state: this.shown() })
    const result = this.queue.then(async () => {
      let error: string | null = null
      try {
        this.saved = await this.transport.send(command)
      } catch (err) {
        error = err instanceof Error ? err.message : "Couldn't save. Try again."
      }
      this.sending = this.sending.filter((c) => c !== command)
      if (!instant) this.waiting -= 1
      this.update({ state: this.shown(), ...(error ? { error } : {}) })
      return error == null
    })
    this.queue = result
    return instant ? Promise.resolve(true) : result
  }

  /** Build and save every relay still missing; resolves to why it couldn't, or null. */
  buildRelays = (): Promise<string | null> => {
    if (this.building) {
      this.again = true
      return this.building
    }
    this.building = (async () => {
      let error: string | null = null
      do {
        this.again = false
        const built = await buildMissingRelays(this.snapshot.state, this.transport.buildLineup)
        error = built.error
        if (!this.again && built.sets.length > 0) await this.send({ type: "saveRelays", sets: built.sets })
      } while (this.again)
      return error
    })().finally(() => {
      this.building = null
      this.update({ buildingRelays: false })
    })
    this.update({ buildingRelays: true })
    return this.building
  }

  /**
   * Send a command. One that can be shown straight away resolves at once, and is undone with the
   * error shown if it fails to save; the rest resolve when saved, false if they weren't.
   */
  run = async (command: IntrasquadCommand): Promise<boolean> => {
    const done = await this.send(command)
    // Relays go with the teams: whichever lost a swimmer are built again.
    if (done && CHANGES_RELAYS.has(command.type) && !this.snapshot.state.heatSheetFinal) {
      const built = this.buildRelays()
      if (command.type === "balance") await built
    }
    return done
  }

  /** Pick up what others changed: sign-ups, other staff, times typed by timers. */
  poll = async (): Promise<void> => {
    if (this.sending.length > 0) return
    const next = await this.transport.poll(this.saved.version).catch(() => null)
    // A command sent meanwhile brings its own, newer answer.
    if (!next || this.sending.length > 0 || next.version <= this.saved.version) return
    this.saved = next
    this.update({ state: next })
  }
}
