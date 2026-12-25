import { swimKey, type IntrasquadTiming, type TimerSwim, type WatchEntry } from "./timers"

/** A timer's entry for a swim; `entry` null takes theirs back. */
export type TimerSave = { eventId: string; heat: number; lane: number; entry: WatchEntry | null }

/** The server said no, so sending the same again won't help. */
export class TimerRejected extends Error {}

export type TimingTransport = {
  /** Save an entry; throws TimerRejected when it's refused, anything else when it didn't get there. */
  save: (save: TimerSave) => Promise<IntrasquadTiming>
  /** The meet if it has moved on from this version, else null. */
  poll: (version: number) => Promise<IntrasquadTiming | null>
  /** Entries not saved yet, kept on the device in case the page closes. */
  store: { read: () => Promise<TimerSave[]>; write: (saves: TimerSave[]) => Promise<void> }
}

export type TimingSnapshot = {
  timing: IntrasquadTiming
  /** Swims (by swimKey) whose entry hasn't reached the server. */
  unsaved: ReadonlySet<string>
  /** The last try didn't get through; it keeps trying. */
  offline: boolean
  error: string | null
}

const RETRY_MS = 4000

/** A timer's times: shown at once, kept on the device, and sent until they're saved. */
export class TimingSession {
  private saved: IntrasquadTiming
  private queue: TimerSave[] = []
  private busy = false
  private retry: ReturnType<typeof setTimeout> | null = null
  private transport: TimingTransport
  private listeners = new Set<() => void>()
  private snapshot: TimingSnapshot

  constructor(initial: IntrasquadTiming, transport: TimingTransport) {
    this.transport = transport
    this.saved = initial
    this.snapshot = { timing: initial, unsaved: new Set(), offline: false, error: null }
    void transport.store
      .read()
      .catch(() => [])
      .then((left) => {
        if (left.length === 0) return
        // Anything typed since opening is newer.
        const typed = new Set(this.queue.map(swimKey))
        this.queue = [...left.filter((save) => !typed.has(swimKey(save))), ...this.queue]
        this.update()
        void this.flush()
      })
  }

  getSnapshot = () => this.snapshot

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private update(change: Partial<TimingSnapshot> = {}) {
    const waiting = new Map(this.queue.map((save) => [swimKey(save), save]))
    const swims = this.saved.swims.map((swim): TimerSwim => {
      const save = waiting.get(swimKey(swim))
      if (!save) return swim
      return { ...swim, mine: save.entry, entered: swim.entered + (save.entry ? 1 : 0) - (swim.mine ? 1 : 0) }
    })
    this.snapshot = { ...this.snapshot, timing: { ...this.saved, swims }, unsaved: new Set(waiting.keys()), ...change }
    for (const listener of this.listeners) listener()
  }

  save = (save: TimerSave) => {
    // Only the latest for a swim matters, unless the one before is already on its way.
    this.queue = [...this.queue.filter((q, i) => (this.busy && i === 0) || swimKey(q) !== swimKey(save)), save]
    void this.transport.store.write(this.queue).catch(() => {})
    this.update({ error: null })
    void this.flush()
  }

  private async flush() {
    if (this.busy || this.queue.length === 0) return
    if (this.retry) clearTimeout(this.retry)
    this.retry = null
    this.busy = true
    const [next] = this.queue
    let change: Partial<TimingSnapshot> = { offline: false }
    let done = true
    try {
      this.saved = await this.transport.save(next)
    } catch (err) {
      if (err instanceof TimerRejected) change = { offline: false, error: err.message }
      else {
        change = { offline: true }
        done = false
      }
    }
    this.busy = false
    // Done with, or typed over while it was on its way.
    const again = this.queue.some((save) => save !== next && swimKey(save) === swimKey(next))
    if (done || again) this.queue = this.queue.filter((save) => save !== next)
    void this.transport.store.write(this.queue).catch(() => {})
    this.update(change)
    if (!done) this.retry = setTimeout(() => void this.flush(), RETRY_MS)
    else void this.flush()
  }

  poll = async (): Promise<void> => {
    if (this.busy) return
    if (this.queue.length > 0) return this.flush()
    const next = await this.transport.poll(this.saved.version).catch(() => null)
    if (!next || this.busy || next.version <= this.saved.version) return
    this.saved = next
    this.update()
  }

  dispose = () => {
    if (this.retry) clearTimeout(this.retry)
  }
}
