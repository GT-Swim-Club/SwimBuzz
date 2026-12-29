/* The intrasquad's seeding, timing, scoring and team balancing. Pure functions: no database. */
import assert from "node:assert/strict"
import { registerHooks } from "node:module"

// The shared package's files import each other without extensions, as bundlers allow.
registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context)
    } catch (err) {
      if (specifier.startsWith(".")) return next(`${specifier}.ts`, context)
      throw err
    }
  },
})
const {
  applyCommand, balanceTeams, canTime, dropIndex, enteredLegTimes, entriesByEvent, entriesDropped, eventNames, eventPicksName, eventSettled, fillEvents, heatSizes, laneFromWatches, lanesFromCenter, laneSwims, movedEventIds, officialTime, orderForRest, findBestOrderCost, orderOptimal,
  placeRows, planEvents, programOf, projectRelays, readTyped, relayLegTags, pointsApart, relaysOptimal, relaySetsLost, relaysLocked, relayLegTimes, relayTimesLabel, reorderEvents, RunSession, scoreEvent, seedHeats, signupsOpenAt, splitDistances, splitIntervals, suggestBreaks, suggestChanges, swimmerEntries, swimmersByGender, teamsBalanced,
  teamLanes, teamTotals, TimerRejected, timerSwims, TimingSession, toggleEvents, toggleTyped, typedTimes, watchesDisagree,
} = await import("../../../packages/shared/src/intrasquad/index.ts")
const { parseTypedTime, punctuateTypedTime, typeTimeKey } = await import("../../../packages/shared/src/typed-time.ts")
const { compareIntrasquadEvents, intrasquadEntryName } = await import("../../../packages/shared/src/intrasquad.ts")

// Relays say who they're for where they're picked; individual events don't need to.
const picks = [["200 Free Relay", "X"], ["50 Free", "X"], ["200 Free Relay", "F"]]
  .map(([event, gender]) => ({ event, gender, isRelay: event.endsWith("Relay") }))
assert.deepEqual(picks.sort(compareIntrasquadEvents).map(intrasquadEntryName), ["50 Free", "Women 200 Free Relay", "Mixed 200 Free Relay"])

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
assert.equal(officialTime([28340, 28100, 28400]), 28280)
assert.equal(officialTime([28340, 28350, 28350]), 28340, "cut to hundredths")
assert.equal(officialTime([28340, 28350]), 28340)
assert.equal(officialTime([28340]), 28340)
assert.equal(officialTime([]), null)
assert.ok(watchesDisagree([28000, 28310]))
assert.ok(!watchesDisagree([28000, 28300]))
for (const [text, ms] of [["2834", 28340], ["28.34", 28340], ["28.3", 28300], ["10234", 62340], ["1:02.34", 62340], ["934", 9340], ["161234", 972340]]) {
  assert.equal(parseTypedTime(text), ms, text)
}
// One key at a time, "<" being backspace.
const typeTime = (keys) => [...keys].reduce(typeTimeKey, "")
for (const [keys, shown] of [
  ["28", "28"], ["283", "2.83"], ["2834", "28.34"], ["10234", "1:02.34"], ["1705339", "17:05.33"],
  ["28.", "28."], ["28.3", "28.3"], ["28.34", "28.34"], ["1:02", "1:02"], ["1:02.3", "1:02.3"], ["1:02.34", "1:02.34"], ["17:05.33", "17:05.33"],
  ["1:0234", "1:02.34"], ["1.02.34", "1:02.34"],
  ["2834<", "28.3"], ["2834<5", "28.35"], ["2834<<<34", "28.34"], ["28.34<<51", "28.51"], ["10234<<<<1.99", "1:01.99"], ["10234<<<<<<<2834", "28.34"],
]) {
  assert.equal(typeTime(keys), shown, keys)
}
assert.equal(punctuateTypedTime("1:38.3", ""), "1:38.3", "pasted")
assert.equal(punctuateTypedTime("102345", "1:02.34"), "10:23.45", "typed faster than it's shown")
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
// Unavoidable: still an order.
const restOf = (ms) => [{ id: "x", heats: [heat(["a"])], breakMs: ms - 30000 }, { id: "y", heats: [heat(["a"])] }]
assert.deepEqual(orderForRest(restOf(30000)).sort(), ["x", "y"])
assert.deepEqual(orderForRest([]), [])
// Optimal once optimized, whatever order the events were in, and until one's moved.
{
  const crowded = names.map((n, i) => ({ id: n, heats: [heat([`s${i % 4}`, `s${(i + 1) % 4}`, `s${(i * 3) % 5}`])] }))
  const best = await new Promise((found) => void findBestOrderCost(crowded, found))
  assert.equal(orderOptimal(crowded, best), false)
  for (const from of [crowded, [...crowded].reverse()]) {
    const optimized = byId(from, orderForRest(from))
    assert.equal(orderOptimal(optimized, best), true)
    assert.deepEqual(orderForRest(optimized), optimized.map((e) => e.id), "nothing left to do")
    assert.equal(await new Promise((found) => void findBestOrderCost(optimized, found)), best)
  }
}

// Breaks: wherever anyone has under three minutes, and not again once there is one.
const crowd = ["a", "b", "c", "d"]
const tight = [
  { id: "x", heats: [heat(crowd)] },
  { id: "y", heats: [heat(["e"])] },
  { id: "z", heats: [heat(crowd)] },
]
assert.deepEqual(suggestBreaks(tight), [{ afterEventId: "x", swimmers: 4 }])
assert.deepEqual(suggestBreaks([{ ...tight[0], breakMs: 300000 }, tight[1], tight[2]]), [])
assert.deepEqual(suggestBreaks(restOf(180000)), [])
assert.deepEqual(suggestBreaks(restOf(179000)), [{ afterEventId: "x", swimmers: 1 }])
// However many places that happens, each once, the most swimmers first.
const often = [...["p", "q", "r"].map((id) => ({ id, heats: [heat(["f"])] })), ...tight]
assert.deepEqual(suggestBreaks(often).map((s) => [s.afterEventId, s.swimmers]), [["x", 4], ["p", 1], ["q", 1]])
assert.deepEqual(suggestBreaks([]), [])
// Turned down: not suggested again, nor in the next gap over.
assert.deepEqual(suggestBreaks([{ ...tight[0], noBreak: true }, tight[1], tight[2]]), [])

// Dragging: nothing until the finger passes a neighbor's middle.
const middles = [10, 30, 50, 70]
assert.deepEqual([[1, 35], [1, 51], [1, 500], [1, 9], [2, 29], [2, 45], [0, -5]].map(([from, y]) => dropIndex(middles, from, y)), [1, 2, 3, 0, 1, 2, 0])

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
  // Neither team is stronger in the women or the men either.
  const apart = ["F", "M"].map((g) => gap(list.filter((s) => s.gender === g), teams)).concat(gap(list, teams))
  if (n >= 30) assert.ok(apart.every((points) => points <= 2), `gaps ${apart} for ${n}`)
  assert.ok(performance.now() - started < 3000, `too slow for ${n}`)
}
// Points stay even, and every event that can has both teams in it.
{
  const list = Array.from({ length: 24 }, (_, i) => ({ id: `t${String(i).padStart(2, "0")}`, gender: i % 2 ? "F" : "M", points: 10, eventIds: [`e${i % 6}`], team: null, locked: false }))
  const teams = balanceTeams(list)
  assert.equal(gap(list, teams), 0)
  for (let e = 0; e < 6; e++) assert.equal(countGap(list, teams, (s) => s.eventIds[0] === `e${e}`), 0, `event ${e}`)
}
// Balanced teams have nothing left to balance, until someone moves or joins.
const drawn = state
for (const n of [3, 9, 30, 81]) {
  const list = swimmers(n)
  const teams = balanceTeams(list)
  const even = list.map((s) => ({ ...s, team: teams.get(s.id) }))
  assert.ok(!teamsBalanced(list), "no teams yet")
  assert.ok(teamsBalanced(even), `balanced ${n}`)
  assert.ok(!teamsBalanced(even.map((s, i) => (i === 0 ? { ...s, team: null } : s))), "one unassigned")
  if (n > 3) assert.ok(!teamsBalanced(even.map((s) => (s.gender === "F" ? { ...s, team: 1 } : s))), "women on one team")
}
// The tests below are for the swimmers they'd have drawn without these.
state = drawn
const locked = swimmers(20).map((s, i) => (i < 4 ? { ...s, team: 2, locked: true } : s))
const kept = balanceTeams(locked)
assert.ok(locked.slice(0, 4).every((s) => kept.get(s.id) === 2))
const after = swimmers(40)
const teams = balanceTeams(after)
const left = after.map((s) => ({ ...s, team: teams.get(s.id) })).sort((a, b) => b.points - a.points).slice(1)
const before = gap(left, new Map(left.map((s) => [s.id, s.team])))
const [suggestion] = suggestChanges(left)
const beforeEach = ["F", "M"].reduce((n, g) => n + gap(left.filter((s) => s.gender === g), new Map(left.map((s) => [s.id, s.team]))), before)
assert.ok(suggestion && suggestion.gap + suggestion.women + suggestion.men < beforeEach)
assert.equal(pointsApart({ ids: [], gap: 4, women: 3, men: 1 }), "Points apart: 3 women, 1 men, 4 total")
assert.equal(pointsApart({ ids: [], gap: 0, women: 0, men: null }), "Even points")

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
    gender: "X",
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

// Timers' watches
const w = (ms, splitMs = []) => ({ ms, splitMs })
assert.deepEqual(laneFromWatches([w(28340), w(28400)], 0), { watchMs: [28340, 28400], splitMs: [], status: null })
assert.deepEqual(laneFromWatches([w(null)], 0), { watchMs: [], splitMs: [], status: "NS" })
assert.deepEqual(laneFromWatches([w(null), w(28340)], 0), { watchMs: [28340], splitMs: [], status: null }, "a time outweighs a no-show")
assert.deepEqual(laneFromWatches([w(60000), w(60100, [29000])], 1).splitMs, [29000])
assert.deepEqual(laneFromWatches([w(28340), { ms: null, splitMs: [], dq: true }], 0), { watchMs: [28340], splitMs: [], status: "DQ" }, "anyone's DQ counts")
assert.deepEqual(laneFromWatches([], 0), { watchMs: [], splitMs: [], status: null })
const laneOf = (watchMs, more = {}) => ({ watchMs, status: null, staffSet: false, ...more })
assert.ok(eventSettled([laneOf([1000, 1400]), laneOf([1000]), laneOf([], { status: "NS" })]), "one time a lane, however far apart")
assert.ok(!eventSettled([laneOf([1000]), laneOf([])]), "a lane without one")
assert.ok(!eventSettled([]))

// A small meet: two events, two swimmers on lane 4 and one on lane 5.
const person = (id, team, eventIds) => ({
  id: `sw-${id}`, athleteId: id, name: id, gender: "F", team, teamLocked: false, scratched: false,
  entries: eventIds.map((eventId, i) => ({ eventId, seedMs: 30000 + i, coachSeedMs: null, legMs: [], scratched: false })),
})
const onLane = (eventId, heat, lane, athleteId) => ({ eventId, heat, lane, athleteId, relayId: null, watchMs: [], splitMs: [], status: null, staffSet: false })
const eventItem = (id, number) => ({ id, number, event: "50 Free", gender: "F", isRelay: false, posted: false })
const meet = {
  meetId: "m", version: 1, timeZone: "America/New_York", course: "SCY", scoreByGender: false, scoring: table,
  settings: { lanes: [4, 5], splits: false, phoneTiming: true, teamOne: "Gold", teamTwo: "White", signupsOpen: false, signupClosesAt: null, maxEvents: null, maxRelays: null },
  eventsOrdered: true, heatSheetFinal: true, events: [eventItem("e1", 1), eventItem("e2", 2)],
  swimmers: [person("ann", 1, ["e1", "e2"]), person("bea", 2, ["e1"]), person("cat", 1, ["e1"])],
  relays: [], lanes: [onLane("e1", 1, 4, "ann"), onLane("e1", 1, 5, "bea"), onLane("e1", 2, 4, "cat"), onLane("e2", 1, 4, "ann")],
  roster: [], bests: {}, legTimes: {},
}
const timingOf = (entries = {}) => ({
  version: 1, lanes: [4, 5], teams: ["Gold", "White"], score: [0, 0],
  ...timerSwims(meet, (s) => entries[`${s.eventId}/${s.heat}/${s.lane}`] ?? { entered: 0, mine: null }),
})
assert.deepEqual(laneSwims(timingOf(), 4).swims.map((s) => s.name), ["ann", "cat", "ann"])
assert.equal(laneSwims(timingOf(), 4).next.heat, 1)
const mine = { entered: 1, mine: w(28000) }
assert.equal(laneSwims(timingOf({ "e1/1/4": mine }), 4).next.name, "cat")
const others = (entered) => ({ entered, mine: null })
assert.equal(laneSwims(timingOf({ "e1/1/4": others(2) }), 4).next.name, "ann", "room for a third watch")
assert.equal(laneSwims(timingOf({ "e1/1/4": others(3) }), 4).next.name, "cat")
assert.equal(laneSwims(timingOf({ "e1/1/4": others(1), "e1/2/4": others(1) }), 4).next.name, "cat", "someone new starts where the lane is up to")
// An event can post before a lane's second watch: its last swim stays up for them until the lane moves on.
const postedFirst = (entries) => ({ ...timingOf(entries), events: timingOf().events.map((e) => ({ ...e, posted: e.id === "e1" })) })
assert.equal(laneSwims(postedFirst({ "e1/1/4": mine, "e1/2/4": others(1) }), 4).next.name, "cat")
assert.equal(laneSwims(postedFirst({ "e1/1/4": mine, "e1/2/4": others(1), "e2/1/4": others(1) }), 4).next.eventId, "e2")
assert.equal(laneSwims(timingOf({ "e1/1/4": others(1), "e1/2/4": mine, "e2/1/4": mine }), 4).next, null, "done, though there's room for more watches")
assert.equal(laneSwims(timingOf({ "e1/1/4": mine, "e1/2/4": mine, "e2/1/4": mine }), 4).next, null)
const [first] = timingOf({ "e1/1/4": mine }).swims
assert.ok(canTime({ ...first, entered: 3 }), "their own, to fix a typo")
assert.ok(canTime({ ...first, mine: null, entered: 2 }))
assert.ok(!canTime({ ...first, mine: null, entered: 3 }))
assert.ok(!canTime({ ...first, staffSet: true }))

// A lane swap after times are in keeps them from its timers.
const timedMeet = { ...meet, lanes: meet.lanes.map((l, i) => (i === 0 ? { ...l, watchMs: [28000] } : l)) }
const swapped = applyCommand(timedMeet, { type: "moveLane", eventId: "e1", from: { heat: 1, lane: 4 }, to: { heat: 1, lane: 5 } })
assert.equal(swapped.lanes.find((l) => l.eventId === "e1" && l.athleteId === "ann").staffSet, true)
assert.equal(swapped.lanes.find((l) => l.eventId === "e1" && l.athleteId === "bea").staffSet, false)

// A timer's saves: shown at once, kept while offline, dropped when refused.
const settle = () => new Promise((resolve) => setTimeout(resolve, 5))
let stored = []
let online = false
const sent = []
const timer = new TimingSession(timingOf(), {
  save: async (save) => {
    if (!online) throw new Error("offline")
    if (save.lane === 5) throw new TimerRejected("Staff entered this lane's time")
    sent.push(save)
    return { ...timingOf({ [`${save.eventId}/${save.heat}/${save.lane}`]: { entered: 1, mine: save.entry } }), version: 1 + sent.length }
  },
  poll: async () => null,
  store: { read: async () => stored, write: async (saves) => void (stored = saves) },
})
const at = { eventId: "e1", heat: 1, lane: 4 }
timer.save({ ...at, entry: w(28000) })
timer.save({ ...at, entry: w(28340) })
await settle()
assert.equal(timer.getSnapshot().timing.swims[0].mine.ms, 28340)
assert.equal(timer.getSnapshot().offline, true)
assert.deepEqual(stored.map((s) => s.entry.ms), [28340], "only the latest is kept")
online = true
await timer.poll()
await settle()
assert.deepEqual(sent.map((s) => s.entry.ms), [28340])
assert.deepEqual([timer.getSnapshot().offline, timer.getSnapshot().unsaved.size, stored.length], [false, 0, 0])
timer.save({ ...at, lane: 5, entry: w(29000) })
await settle()
assert.equal(timer.getSnapshot().error, "Staff entered this lane's time")
assert.equal(timer.getSnapshot().unsaved.size, 0)
timer.dispose()

// Times typed on an entry form.
const [solo, freeRelay, medley] = [["50 Free", false], ["200 Free Relay", true], ["200 Medley Relay", true]].map(([event, isRelay]) => ({
  id: event, number: 0, event, gender: "X", isRelay, posted: false,
}))
const form = [solo, freeRelay, medley]
let typed = toggleTyped(form, { [solo.id]: ["25.10"] }, freeRelay)
assert.deepEqual(typed[freeRelay.id], ["25.10"], "starts with what's typed for the same swim")
typed = toggleTyped(form, typed, medley)
assert.deepEqual(typed[medley.id], ["", "", "", "25.10"])
assert.deepEqual(Object.keys(toggleTyped(form, typed, freeRelay)), [solo.id, medley.id])
const read = readTyped(form, { ...typed, [medley.id]: ["", "3310", "", "25.10"] }, true)
assert.deepEqual(read.entries.map((e) => [e.seedMs, e.legMs]), [[25100, undefined], [null, [25100]], [null, [0, 33100, 0, 25100]]])
assert.deepEqual(typedTimes(form, read.entries.map((e) => ({ legMs: [], ...e })))[medley.id], ["", "33.10", "", "25.10"], "and back")
assert.equal(relayTimesLabel(medley, [0, 33100, 0, 25100]), "Breast 33.10, Free 25.10")
assert.equal(relayTimesLabel(freeRelay, [25100]), "25.10")
assert.deepEqual(relayLegTags(medley, [0, 33100, 0, 25100]), [{ tag: "BR", swim: "50 Breast", ms: 33100 }, { tag: "FR", swim: "50 Free", ms: 25100 }])
assert.deepEqual(relayLegTags(freeRelay, [25100]), [{ tag: null, swim: "50 Free", ms: 25100 }])
const blank = { [medley.id]: ["", "", "", ""] }
assert.equal(readTyped(form, blank, true).error, "Enter a time for a stroke in the Mixed 200 Medley Relay")
assert.deepEqual(readTyped(form, blank, false).entries[0].legMs, [], "a coach needn't")
assert.equal(readTyped(form, { [medley.id]: ["abc", "", "", ""] }, false).error, "Check the 50 Back time for the Mixed 200 Medley Relay")
// They stand in for the times on record, for the strokes given; someone who gave none keeps theirs.
const relayMeet = { ...meet, events: [medley], legTimes: { ann: { "50 Back": 30000, "50 Free": 26000 }, bea: { "50 Fly": 29000 } },
  swimmers: [person("ann", 1, [medley.id]), person("bea", 2, [medley.id])] }
relayMeet.swimmers[0].entries[0].legMs = [0, 33100, 0, 25100]
assert.deepEqual(enteredLegTimes(relayMeet, medley), { ann: { breast: 33100, free: 25100 } })
assert.deepEqual(relayLegTimes(relayMeet, medley), { ann: { "50 Breast": 33100, "50 Free": 25100 }, bea: { "50 Fly": 29000 } })

// Moving events: breaks stay in their spots, and one turned down is forgotten once its neighbors change.
const lineup = [["a", 5], ["b", 0], ["c", null], ["d", null]].map(([id, breakMinutes], i) => ({ ...eventItem(id, i + 1), breakMinutes }))
const breaksOf = (events) => events.map((e) => `${e.id}${e.breakMinutes ?? ""}`).join(" ")
assert.equal(breaksOf(reorderEvents(lineup, ["b", "c", "a", "d"])), "b5 c a d")
assert.equal(breaksOf(reorderEvents(lineup, ["d", "a", "b", "c"])), "d5 a b0 c")
assert.equal(breaksOf(reorderEvents(lineup, ["a", "c", "b", "d"])), "a5 c b d")
const open = { ...meet, heatSheetFinal: false, lanes: [], events: [eventItem("e1", 1), eventItem("none", 0), { ...eventItem("e2", 2), breakMinutes: null }] }
assert.deepEqual(movedEventIds(open, "e2", 0), ["e2", "e1", "none"], "an event nobody entered stays last")
const program = programOf(applyCommand(open, { type: "orderEvents", eventIds: movedEventIds(open, "e2", 0) }))
assert.deepEqual(program.map((e) => [e.event.id, e.event.number, e.heats]), [["e2", 1, 1], ["e1", 2, 2]])
assert.deepEqual(program.map((e) => e.suggestion?.swimmers ?? 0), [1, 0], "ann swims twice in a row")
const refused = programOf(applyCommand(applyCommand(open, { type: "orderEvents", eventIds: ["e1", "e2", "none"] }), { type: "setBreak", eventId: "e1", minutes: 0 }))
assert.deepEqual(refused.map((e) => e.suggestion), [null, null])

// Checking events on and off.
const offered = eventNames({ ...meet, events: [] })
const eventsOf = (state, name) => state.events.filter((e) => e.event === name).map((e) => e.gender).sort().join("")
const filled = (state, kind, genders) => applyCommand(state, { type: "setEvents", ...fillEvents(state, offered[kind], genders) })
const mixedFree = { ...meet, eventsOrdered: false, heatSheetFinal: false, relays: [], lanes: [],
  events: [{ id: "x50", number: 0, event: "50 Free", gender: "X", isRelay: false, posted: false }],
  swimmers: [person("ann", null, ["x50"]), { ...person("bob", null, ["x50"]), gender: "M" }] }
const seedsIn = (state, gender) => {
  const { id } = state.events.find((e) => e.event === "50 Free" && e.gender === gender)
  return state.swimmers.filter((s) => s.entries.some((e) => e.eventId === id && e.seedMs === 30000)).map((s) => s.athleteId).join()
}
const apart = filled(mixedFree, "individual", ["F", "M"])
assert.equal(apart.events.length, offered.individual.length * 2)
assert.deepEqual([eventsOf(apart, "50 Free"), seedsIn(apart, "F"), seedsIn(apart, "M")], ["FM", "ann", "bob"], "sign-ups follow the event")
const together = filled(apart, "individual", ["X"])
assert.deepEqual([together.events.length, seedsIn(together, "X")], [offered.individual.length, "ann,bob"], "and back")
assert.equal(entriesDropped(mixedFree, fillEvents(mixedFree, offered.individual, ["F", "M"])), 0)
// Relays only ever add up: mixed and women's and men's are different events.
const bothRelays = filled(filled(mixedFree, "relay", ["X"]), "relay", ["F", "M"])
assert.deepEqual([eventsOf(bothRelays, "200 Free Relay"), eventsOf(bothRelays, "50 Free")], ["FMX", "X"])
assert.deepEqual(fillEvents(bothRelays, offered.relay, ["X"]), { add: [], remove: [] })
// One box at a time: women's and men's go together.
const women = { event: "50 Free", gender: "F" }
const men = { event: "50 Free", gender: "M" }
const mixed50 = { event: "50 Free", gender: "X" }
assert.deepEqual(toggleEvents(mixedFree, ["50 Free"], ["F", "M"]), { add: [women, men], remove: [mixed50] })
assert.equal(entriesDropped(mixedFree, toggleEvents(mixedFree, ["50 Free"], ["F", "M"])), 0)
assert.deepEqual(toggleEvents(mixedFree, ["50 Free"], ["X"]), { add: [], remove: [mixed50] })
assert.equal(entriesDropped(mixedFree, toggleEvents(mixedFree, ["50 Free"], ["X"])), 2)
assert.deepEqual(toggleEvents(apart, ["50 Free"], ["F", "M"]), { add: [], remove: [women, men] })
const toggled = (state, name, genders) => applyCommand(state, { type: "setEvents", ...toggleEvents(state, [name], genders) })
assert.equal(eventsOf(toggled(bothRelays, "200 Free Relay", ["F", "M"]), "200 Free Relay"), "X")
assert.equal(eventsOf(toggled(bothRelays, "200 Free Relay", ["X"]), "200 Free Relay"), "FM")
// Only the women's left, from the order of events: the men's comes back.
const womenOnly = applyCommand(apart, { type: "setEvents", add: [], remove: [men] })
assert.deepEqual(toggleEvents(womenOnly, ["50 Free"], ["F", "M"]), { add: [men], remove: [] })
assert.deepEqual([[women, men], [mixed50], [women]].map(eventPicksName), ["Women & Men 50 Free", "Mixed 50 Free", "Women 50 Free"])
// All on, the fill clears them, and leaves the other kinds alone.
const cleared = applyCommand(bothRelays, { type: "setEvents", ...toggleEvents(bothRelays, offered.relay, ["X"]) })
assert.deepEqual([eventsOf(cleared, "200 Free Relay"), eventsOf(cleared, "50 Free")], ["FM", "X"])
assert.equal(applyCommand(apart, { type: "setEvents", ...toggleEvents(apart, offered.individual, ["F", "M"]) }).events.length, 0)
assert.equal(eventPicksName(toggleEvents(apart, offered.individual, ["F", "M"]).remove), "44 events")
// A new event takes the place of the one it replaces.
const three = ["50 Back", "50 Free", "50 Fly"].map((event) => ({ id: event, number: 0, event, gender: "X", isRelay: false, posted: false }))
assert.deepEqual(
  planEvents({ ...mixedFree, events: three }, { add: [women, { event: "50 Free", gender: "M" }], remove: [{ event: "50 Free", gender: "X" }] })
    .order.map((e) => `${e.gender} ${e.event}`),
  ["X 50 Back", "F 50 Free", "M 50 Free", "X 50 Fly"]
)
// Checked and unchecked faster than it saves.
let onServer = { ...mixedFree, version: 1 }
const quick = new RunSession(onServer, {
  send: async (command) => (onServer = { ...applyCommand(onServer, command), version: onServer.version + 1 }),
  poll: async () => null, buildLineup: async () => [],
})
for (let i = 0; i < 3; i++) void quick.run({ type: "setEvents", ...toggleEvents(quick.getSnapshot().state, ["50 Back"], ["F", "M"]) })
assert.equal(eventsOf(quick.getSnapshot().state, "50 Back"), "FM")
for (let i = 0; i < 10; i++) await settle()
assert.deepEqual([eventsOf(onServer, "50 Back"), quick.getSnapshot().saving, quick.getSnapshot().error], ["FM", false, null])

// Taking everyone off their team unlocks them and drops the relays, until the heat sheet is final.
const teamed = { ...meet, heatSheetFinal: false, swimmers: meet.swimmers.map((s) => ({ ...s, teamLocked: true })), relays: [{ eventId: "r", team: 1 }] }
const unteamed = applyCommand(teamed, { type: "clearTeams" })
assert.equal(applyCommand({ ...teamed, heatSheetFinal: true }, { type: "clearTeams" }), null)
assert.ok(unteamed.swimmers.every((s) => s.team == null && !s.teamLocked) && unteamed.relays.length === 0)

// Relays come from the sign-ups: leaving one takes the relays you're on, or those too few are left to fill.
{
  const signedUp = ["a", "b", "c", "d", "e"].map((id) => ({ ...person(id, 1, ["r"]), entries: [{ eventId: "r", seedMs: null, coachSeedMs: null, legMs: [], scratched: false }] }))
  const relayMeet = {
    ...meet, heatSheetFinal: false, events: [{ ...eventItem("r", 1), event: "200 Free Relay", gender: "X", isRelay: true }], lanes: [], swimmers: signedUp,
    relays: [{ id: "x", eventId: "r", team: 1, letter: "A", legs: ["a", "b", "c", "d"], customMs: [], seedMs: 100000 }],
  }
  assert.deepEqual(relaySetsLost(relayMeet, "a", ["r"]), [{ eventId: "r", team: 1 }], "on it")
  assert.deepEqual(relaySetsLost(relayMeet, "e", ["r"]), [], "an alternate, with four left")
  assert.deepEqual(relaySetsLost(relayMeet, "a", ["other"]), [], "a different event")
  const four = { ...relayMeet, swimmers: signedUp.filter((s) => s.athleteId !== "d") }
  assert.deepEqual(relaySetsLost(four, "e", ["r"]), [{ eventId: "r", team: 1 }], "three left")
  assert.equal(applyCommand(relayMeet, { type: "scratch", athleteId: "b", eventId: "r", scratched: true }).relays.length, 0)
  assert.equal(applyCommand(relayMeet, { type: "scratch", athleteId: "e", eventId: "r", scratched: true }).relays.length, 1)

  // Set once the program is final, but for a scratch, and for good once the event's results are posted.
  const relay = relayMeet.events[0]
  const swap = { type: "saveRelays", sets: [{ eventId: "r", team: 1, relays: [{ legs: ["a", "e", "c", "d"], seedMs: 99000 }] }] }
  assert.ok(!relaysLocked(relayMeet, relay, 1))
  const final = { ...relayMeet, heatSheetFinal: true }
  assert.ok(relaysLocked(final, relay, 1))
  assert.equal(applyCommand(final, swap), null)
  for (const scratch of [{ athleteId: "b" }, { athleteId: "b", eventId: "r" }]) {
    const short = applyCommand(final, { type: "scratch", scratched: true, ...scratch })
    assert.ok(!relaysLocked(short, relay, 1), "someone to replace")
    assert.ok(relaysLocked({ ...short, events: [{ ...relay, posted: true }] }, { ...relay, posted: true }, 1))
    const filled = applyCommand(short, swap)
    assert.deepEqual(filled.relays[0].legs, ["a", "e", "c", "d"])
    assert.ok(relaysLocked(filled, relay, 1), "set again")
  }
  assert.ok(relaysLocked(applyCommand(final, { type: "scratch", athleteId: "e", scratched: true }), relay, 1), "an alternate's scratch")
}

// Staff's commands: shown before they're saved, undone when they fail, newer answers only.
let fail = false
let server = meet
const staff = new RunSession(meet, {
  send: async (command) => {
    await settle()
    if (fail) throw new Error("No")
    return (server = { ...applyCommand(server, command), version: server.version + 1 })
  },
  poll: async (version) => (server.version > version ? server : null),
  buildLineup: async () => [],
})
assert.equal(await staff.run({ type: "setBreak", eventId: "e1", minutes: 5 }), true)
assert.deepEqual([staff.getSnapshot().state.events[0].breakMinutes, staff.getSnapshot().saving, staff.getSnapshot().pending], [5, true, false])
await settle(); await settle()
assert.equal(staff.getSnapshot().saving, false)
fail = true
await staff.run({ type: "setBreak", eventId: "e1", minutes: null })
assert.equal(staff.getSnapshot().state.events[0].breakMinutes, null)
await settle(); await settle()
assert.deepEqual([staff.getSnapshot().state.events[0].breakMinutes, staff.getSnapshot().error], [5, "No"])
server = { ...server, version: 9, events: server.events.map((e) => ({ ...e, posted: true })) }
await staff.poll()
assert.ok(staff.getSnapshot().state.events[0].posted)

// The Entries tab: a swimmer's times in event order, an event's fastest first, and what to check them against.
{
  const entry = (eventId, seedMs, more = {}) => ({ eventId, seedMs, coachSeedMs: null, legMs: [], scratched: false, ...more })
  const swimmer = (athleteId, gender, entries, scratched = false) => ({ id: athleteId, athleteId, name: athleteId, gender, team: null, teamLocked: false, scratched, entries })
  const list = {
    events: [
      { id: "free", number: 0, event: "50 Free", gender: "M", isRelay: false, posted: false },
      { id: "relay", number: 0, event: "200 Free Relay", gender: "X", isRelay: true, posted: false },
    ],
    swimmers: [
      swimmer("ana", "F", [entry("relay", null, { legMs: [25100] })]),
      swimmer("ben", "M", [entry("relay", null), entry("free", 23000)]),
      swimmer("cal", "M", [entry("free", 26000, { coachSeedMs: 22000 })]),
      swimmer("dan", "M", [entry("free", 21000)], true),
      swimmer("eli", "M", [entry("free", 30000)]),
    ],
    bests: { ana: { "50 Free": 29000 }, ben: { "50 Free": 22900 }, eli: { "50 Free": 24000 } },
  }
  assert.deepEqual(swimmerEntries(list, list.swimmers[1]).map((e) => [e.shortName, e.time, e.check]), [["50 Free", "23.00", null], ["Mxd 200 Free Relay", "", null]])
  assert.deepEqual(swimmersByGender(list.swimmers).map((g) => [g.label, g.rows.length, g.count]), [["Women", 1, 1], ["Men", 4, 3]])
  assert.deepEqual(swimmersByGender([]), [])
  const [free, relay] = entriesByEvent(list, list.swimmers)
  assert.deepEqual(free.rows.map((e) => [e.swimmer.name, e.time, e.check]), [["cal", "22.00", "No PB"], ["ben", "23.00", null], ["eli", "30.00", "PB 24.00"], ["dan", "21.00", null]])
  assert.deepEqual([free.count, relay.count, relay.rows[0].legs], [3, 2, [{ tag: null, time: "25.10", check: "PB 29.00" }]])
  assert.deepEqual(entriesByEvent(list, [list.swimmers[0]]).map((e) => e.event.id), ["relay"])
  const at = Date.parse("2027-01-14T00:00:00Z")
  const closing = (signupsOpen, signupClosesAt) => signupsOpenAt({ signupsOpen, signupClosesAt }, at)
  assert.deepEqual([closing(true, null), closing(true, "2027-01-15T00:00:00Z"), closing(true, "2027-01-13T00:00:00Z"), closing(false, null)], [true, true, false, false])
}

{
  const leg = (athleteId, timeMs, custom = false) => ({ athleteId, name: athleteId, event: "50 Free", timeMs, custom })
  const relay = (...legs) => ({ letter: "A", totalMs: legs.some((l) => l.timeMs == null) ? null : legs.reduce((sum, l) => sum + l.timeMs, 0), legs })
  const shown = (...teams) => ({ relay: "200 Free Relay", course: "SCY", teams })
  const [a, b, c, d, e] = [leg("a", 22000), leg("b", 23000), leg("c", 24000), leg("d", 25000), leg("e", 26000)]
  const best = [relay(a, b, c, d)]
  assert.equal(relaysOptimal(shown(relay(a, b, c, d)), best), true)
  assert.equal(relaysOptimal(shown(relay(a, c, b, d)), best), true, "a tie")
  assert.equal(relaysOptimal(shown(relay(a, b, c, e)), best), false)
  assert.equal(relaysOptimal(shown(), best), false, "nothing built")
  assert.equal(relaysOptimal(shown(relay(a, b, c, d)), [...best, relay(e, e, e, e)]), false, "one relay short")
  assert.equal(relaysOptimal(shown(relay(a, b, c, leg("e", 20000, true))), best), false, "a coach's own time")
  assert.equal(relaysOptimal(shown(relay(a, b, c, leg("d", 27000, true))), best), true, "a coach's own time, same swimmers")
  const nt = [relay(a, b, c, leg("d", null))]
  assert.equal(relaysOptimal(shown(...nt), nt), true, "an NT leg")
  assert.equal(relaysOptimal(shown(relay(a, b, c, leg("f", null))), nt), false)
}

// Highlights at a meet split by team: one team's scores and stats at a time.
{
  const { paginateMeetHighlights } = await import("../../../packages/shared/src/meet-highlights.ts")
  const scores = (...labels) => labels.map((label) => ({ label, value: "1st", page: "teamScores" }))
  const stats = (count) => Array.from({ length: count }, (_, i) => ({ label: `Stat ${i}`, value: i }))
  const split = {
    counters: [...scores("Gold · Women", "Navy · Women", "Gold · Combined", "Navy · Combined"), ...stats(9)],
    teams: [["Gold", 6], ["Navy", 3]].map(([team, count]) => ({ team, counters: stats(count) })),
  }
  const shown = (highlights, team) => paginateMeetHighlights(highlights, team).map((p) => [p.team, p.counters.map((c) => c.label).join()])
  assert.deepEqual(shown(split, "Navy"), [["Navy", "Women,Combined"], ["Navy", "Stat 0,Stat 1,Stat 2"]])
  assert.deepEqual(shown(split, "Gold").length, 3)
  assert.deepEqual(shown(split), shown(split, "Gold"), "the leaders first")
  assert.equal(shown({ ...split, counters: scores("Women") }, "Navy")[0][1], "Women", "scores that don't say whose")
  assert.equal(shown({ counters: split.counters })[0][0], undefined)
}

console.log("intrasquad tests passed")
