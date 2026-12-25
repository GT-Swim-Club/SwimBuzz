export type HeatGroup<T> = {
  /** "Heat 1 of 3"; null for entries without a heat, which come last. */
  label: string | null
  entries: T[]
}

/** One event's entries (already in heat and lane order) by heat, as a heat sheet lists them. */
export function groupByHeat<T>(
  entries: readonly T[],
  heatOf: (entry: T) => { heat?: number | null; heatTotal?: number | null }
): HeatGroup<T>[] {
  const heats = new Map<number | null, HeatGroup<T>>()
  for (const entry of entries) {
    const { heat, heatTotal } = heatOf(entry)
    const key = heat && heat > 0 ? heat : null
    const group = heats.get(key)
    if (group) group.entries.push(entry)
    else heats.set(key, { label: key ? (heatTotal ? `Heat ${key} of ${heatTotal}` : `Heat ${key}`) : null, entries: [entry] })
  }
  return [...heats].sort(([a], [b]) => (a ?? Infinity) - (b ?? Infinity)).map(([, group]) => group)
}
