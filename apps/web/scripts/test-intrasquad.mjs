/* The intrasquad's seeding, timing, scoring and team balancing. Pure functions: no database. */
import assert from "node:assert/strict"
import { lanesFromCenter, teamLanes, heatSizes, seedHeats } from "../src/lib/intrasquad/seeding.ts"
import { officialTime, splitDistances, splitIntervals, watchesDisagree } from "../src/lib/intrasquad/timing.ts"
import { parseTypedTime } from "../../../packages/shared/src/typed-time.ts"
import { placeRows, scoreEvent, teamTotals } from "../src/lib/intrasquad/scoring.ts"
import { orderForRest, shortRests, suggestBreaks } from "../src/lib/intrasquad/order.ts"
import { projectRelays } from "../src/lib/intrasquad/relay-projection.ts"
import { balanceTeams, suggestChanges } from "../src/lib/intrasquad/balance.ts"

// Seeding
const upTo = (n) => Array.from({ length: n }, (_, i) => i + 1)
assert.deepEqual(lanesFromCenter(upTo(8)), [4, 5, 3, 6, 2, 7, 1, 8])
assert.deepEqual(lanesFromCenter(upTo(6)), [3, 4, 2, 5, 1, 6])
assert.deepEqual(lanesFromCenter(upTo(5)), [3, 4, 2, 5, 1])
assert.deepEqual(lanesFromCenter([4, 5, 6, 7]), [5, 6, 4, 7])
assert.deepEqual([1, 2].map((t) => teamLanes([4, 5, 6, 7], t)), [[5, 7], [4, 6]])
assert.deepEqual([1, 2].map((t) => teamLanes([0, 1, 2, 3], t)), [[1, 3], [0, 2]])
assert.deepEqual([1, 2].map((t) => teamLanes([3, 5, 7], t)), [[3, 7], [5]])
assert.deepEqual(heatSizes(17, 8), [3, 6, 8])
assert.deepEqual(heatSizes(8, 8), [8])
assert.deepEqual(heatSizes(0, 8), [])

const entries = (one, two) => [
  ...Array.from({ length: one }, (_, i) => ({ key: `a${String(i).padStart(2, "0")}`, team: 1, seedMs: 20000 + i * 100 })),
  ...Array.from({ length: two }, (_, i) => ({ key: `b${String(i).padStart(2, "0")}`, team: 2, seedMs: 20050 + i * 100 })),
]
for (const lanes of [upTo(4), upTo(5), upTo(6), upTo(8), upTo(10), [4, 5, 6, 7], [3, 5, 7], [2, 7], [0, ...upTo(9)]]) {
  for (const [one, two] of [[1, 0], [4, 4], [6, 2], [11, 3], [20, 19], [9, 0], [0, 7]]) {
    const all = entries(one, two)
    const seeded = seedHeats(all, lanes)
    assert.equal(seeded.length, all.length)
    assert.equal(new Set(seeded.map((s) => s.key)).size, all.length)
    assert.equal(new Set(seeded.map((s) => `${s.heat}-${s.lane}`)).size, all.length)
    assert.ok(seeded.every((s) => lanes.includes(s.lane)))
    assert.equal(Math.max(...seeded.map((s) => s.heat)), Math.ceil(all.length / lanes.length), "no extra heats")
  }
}
const dual = seedHeats(entries(8, 8), upTo(8))
assert.ok(dual.every((s) => s.lane % 2 === (s.key.startsWith("a") ? 1 : 0)), "odd / even lanes")
const fastest = Object.fromEntries(dual.filter((s) => s.heat === 2).map((s) => [s.key, s.lane]))
assert.deepEqual(fastest, { a00: 5, a01: 3, a02: 7, a03: 1, b00: 4, b01: 6, b02: 2, b03: 8 })
const noTeams = seedHeats(entries(2, 2).map((e) => ({ ...e, team: null })), upTo(8))
assert.equal(noTeams.find((s) => s.key === "a00").lane, 4)

const last = seedHeats(entries(3, 3), [4, 5, 6, 7])
assert.deepEqual(Object.fromEntries(last.filter((s) => s.heat === 2).map((s) => [s.key, s.lane])), { a00: 5, a01: 7, b00: 6, b01: 4 })

// Timing
assert.equal(officialTime([28340, 28100, 28400]), 28340)
assert.equal(officialTime([28340, 28350]), 28340)
assert.equal(officialTime([28340]), 28340)
assert.equal(officialTime([]), null)
assert.ok(watchesDisagree([28000, 28310]))
assert.ok(!watchesDisagree([28000, 28300]))
for (const [text, ms] of [["2834", 28340], ["28.34", 28340], ["28.3", 28300], ["10234", 62340], ["1:02.34", 62340], ["934", 9340], ["161234", 972340]]) {
  assert.equal(parseTypedTime(text), ms, text)
}
for (const bad of ["", "abc", "12", "7599", "1:75.00", "000", "NT"]) assert.equal(parseTypedTime(bad), null, bad)
assert.deepEqual(splitDistances("200 Free", false), [50, 100, 150])
assert.deepEqual(splitDistances("50 Free", false), [])
assert.deepEqual(splitDistances("100 Medley Relay", true), [25, 50, 75])
assert.deepEqual(splitIntervals([25000, 52000, 79000], 105000, 3), [25000, 27000, 27000, 26000])
assert.equal(splitIntervals([25000], 105000, 3), null)
assert.equal(splitIntervals([52000, 25000, 79000], 105000, 3), null)

// Scoring
const table = { individual: [5, 3, 1], relay: [10, 6] }
const tied = placeRows([{ key: "a", ms: 1 }, { key: "b", ms: 2 }, { key: "c", ms: 2 }, { key: "d", ms: 3 }], table.individual)
assert.deepEqual([...tied.values()], [{ place: 1, points: 5 }, { place: 2, points: 2 }, { place: 2, points: 2 }, { place: 4, points: 0 }])
const mixed = {
  gender: "X", isRelay: false,
  rows: [
    { key: "m1", ms: 1, team: 1, gender: "M" }, { key: "m2", ms: 2, team: 2, gender: "M" },
    { key: "f1", ms: 3, team: 2, gender: "F" }, { key: "f2", ms: 4, team: 1, gender: "F" },
  ],
}
assert.equal(scoreEvent(mixed, table, true).get("f1").place, 1)
assert.equal(scoreEvent(mixed, table, false).get("f1").place, 3)
assert.deepEqual(teamTotals([mixed], table, true), { women: [3, 5], men: [5, 3], combined: [8, 8] })
assert.deepEqual(teamTotals([mixed], table, false), { women: [0, 0], men: [0, 0], combined: [5, 4] })

// Order of events
const heat = (swimmers, swimMs = 30000) => ({ swimmers, swimMs })
const names = ["a", "b", "c", "d", "e", "f", "g", "h"]
const byId = (events, ids) => ids.map((id) => events.find((e) => e.id === id))
// Listed so that every neighbor shares a swimmer, but an order without that exists.
const paired = names.map((n, i) => ({ id: n, heats: [heat([`s${i}`, `s${(i + 1) % 8}`])] }))
const twoInARow = (events) =>
  events.slice(1).flatMap((e, i) => e.heats.flatMap((h) => h.swimmers).filter((id) => events[i].heats.some((h) => h.swimmers.includes(id))))
assert.ok(twoInARow(paired).length > 0)
const rested = byId(paired, orderForRest(paired))
assert.equal(new Set(rested.map((e) => e.id)).size, 8)
assert.deepEqual(twoInARow(rested), [])
assert.deepEqual(orderForRest(paired), orderForRest(paired), "repeatable")
// Unavoidable: still an order, and it says who.
const both = [{ id: "x", heats: [heat(["a"])] }, { id: "y", heats: [heat(["a"])] }]
assert.deepEqual(shortRests(byId(both, orderForRest(both))), [{ swimmer: "a", minutes: 0 }])
assert.deepEqual(orderForRest([]), [])
assert.deepEqual(shortRests([{ id: "x", heats: [heat(["a"])] }]), [])

// Breaks: only where enough swimmers are short of rest at once, and not again once there is one.
const crowd = ["a", "b", "c", "d"]
const tight = [
  { id: "x", heats: [heat(crowd)] },
  { id: "y", heats: [heat(["e"])] },
  { id: "z", heats: [heat(crowd)] },
]
assert.deepEqual(suggestBreaks(tight), [{ afterEventId: "x", swimmers: 4 }])
assert.deepEqual(suggestBreaks([{ ...tight[0], breakMs: 300000 }, tight[1], tight[2]]), [])
assert.deepEqual(shortRests(tight), crowd.map((swimmer) => ({ swimmer, minutes: 1 })))
// Enough rest: nobody to name.
assert.deepEqual(shortRests([{ ...tight[0], breakMs: 300000 }, tight[1], tight[2]]), [])
// Everyone under five minutes, whoever has the least first.
const uneven = [{ id: "x", heats: [heat(["a"]), heat(["b"])] }, { id: "y", heats: [heat(["c"])] }, { id: "z", heats: [heat(["b"]), heat(["a"])] }]
assert.deepEqual(shortRests(uneven).map((r) => r.swimmer), ["b", "a"])
assert.ok(shortRests(uneven)[0].minutes < shortRests(uneven)[1].minutes)
assert.deepEqual(suggestBreaks(tight.map((e) => ({ ...e, heats: [heat(e.heats[0].swimmers.slice(0, 3))] }))), [])
assert.deepEqual(suggestBreaks([]), [])

// Balancing
let state = 7
const random = () => (state = (state * 1103515245 + 12345) % 2147483648) / 2147483648
const swimmers = (n) => Array.from({ length: n }, (_, i) => ({
  id: `s${i}`, gender: random() < 0.45 ? "F" : "M", points: Math.floor(random() * 50),
  eventIds: ["e1", "e2", "e3", "e4"].filter(() => random() < 0.5), team: null, locked: false,
}))
const countGap = (list, teams, test) => Math.abs(list.filter(test).reduce((n, s) => n + (teams.get(s.id) === 1 ? 1 : -1), 0))
const gap = (list, teams) => Math.abs(list.reduce((n, s) => n + (teams.get(s.id) === 1 ? 1 : -1) * s.points, 0))
for (const n of [2, 9, 30, 81, 120]) {
  const list = swimmers(n)
  const started = performance.now()
  const teams = balanceTeams(list)
  assert.equal(teams.size, n)
  for (const test of [(s) => s.gender === "F", (s) => s.gender === "M", () => true]) assert.ok(countGap(list, teams, test) <= 1)
  if (n >= 9) assert.ok(gap(list, teams) <= 1, `gap ${gap(list, teams)} for ${n}`)
  assert.ok(performance.now() - started < 3000, `too slow for ${n}`)
}
const locked = swimmers(20).map((s, i) => (i < 4 ? { ...s, team: 2, locked: true } : s))
const kept = balanceTeams(locked)
assert.ok(locked.slice(0, 4).every((s) => kept.get(s.id) === 2))
const after = swimmers(40)
const teams = balanceTeams(after)
const left = after.map((s) => ({ ...s, team: teams.get(s.id) })).sort((a, b) => b.points - a.points).slice(1)
const before = gap(left, new Map(left.map((s) => [s.id, s.team])))
const [suggestion] = suggestChanges(left)
assert.ok(suggestion && suggestion.gap < before)

// Relays guessed from sign-ups
const relayTeam = ["a", "b", "c", "d", "e"].map((id) => ({ id, gender: "M" }))
const legMs = (list) => Object.fromEntries(list.map((id, i) => [id, { "50 Free": 20000 + i * 1000, "50 Back": 25000 + i * 100, "50 Breast": 30000 - i * 500, "50 Fly": 24000 + i * 200 }]))
const everyone = () => true
assert.deepEqual(projectRelays({ event: "200 Free Relay", gender: "M" }, relayTeam, legMs(["a", "b", "c", "d", "e"])).times(everyone), [86000])
// The best medley by trying every lineup.
const legNames = ["50 Back", "50 Breast", "50 Fly", "50 Free"]
const known = legMs(["a", "b", "c", "d", "e"])
let bestMedley = Infinity
const tryAll = (used, total) => {
  if (used.length === 4) return void (bestMedley = Math.min(bestMedley, total))
  for (const { id } of relayTeam) if (!used.includes(id)) tryAll([...used, id], total + known[id][legNames[used.length]])
}
tryAll([], 0)
assert.deepEqual(projectRelays({ event: "200 Medley Relay", gender: "M" }, relayTeam, known).times(everyone), [bestMedley])
assert.deepEqual(projectRelays({ event: "200 Free Relay", gender: "X" }, relayTeam, known).times(everyone), [], "mixed needs two women")
// Teams even on individual points alone, but all the relay swimmers would land anywhere: relays even out too.
const big = swimmers(80).map((s) => ({ ...s, points: Math.min(s.points, 20) }))
const signed = big.filter((_, i) => i % 2 === 0)
const fast = Object.fromEntries(signed.map((s) => [s.id, Object.fromEntries(legNames.map((n) => [n, 22000 + Math.floor(random() * 9000)]))]))
const relayPoints = [40, 34, 32, 30, 28, 26, 24, 22]
const relayFor = (event) => {
  const guess = projectRelays({ event, gender: "X" }, signed, fast)
  return {
    swimmerIds: guess.swimmerIds,
    lead: (teamOf) => {
      const [one, two] = [1, 2].map((team) => guess.times((id) => teamOf(id) === team))
      const placed = placeRows([...one.map((ms, i) => ({ key: `1-${i}`, ms })), ...two.map((ms, i) => ({ key: `2-${i}`, ms }))], relayPoints)
      return { points: [...placed].reduce((n, [key, p]) => n + (key[0] === "1" ? 1 : -1) * p.points, 0), relays: one.length - two.length }
    },
  }
}
const relays = [relayFor("200 Free Relay"), relayFor("200 Medley Relay")]
const relayStart = performance.now()
const withRelays = balanceTeams(big, relays)
const leads = relays.map((r) => r.lead((id) => withRelays.get(id)))
const total = big.reduce((n, s) => n + (withRelays.get(s.id) === 1 ? 1 : -1) * s.points, 0) + leads.reduce((n, l) => n + l.points, 0)
assert.ok(Math.abs(total) <= 2, `relay gap ${total}`)
assert.ok(leads.every((l) => l.relays === 0), "as many relays each")
assert.ok(performance.now() - relayStart < 6000, "too slow with relays")
console.log(`80 swimmers with relays: ${Math.round(performance.now() - relayStart)} ms, ${Math.abs(total)} apart`)

console.log("intrasquad tests passed")
