import { crc32 } from "node:zlib"

// Writes a Hy-Tek .hy3 meet entries file the way Team Manager 8 exports one for a meet host. Hy-Tek
// doesn't publish the format: this layout matches real Team Manager entries files (college and high
// school) column for column. A results file from Meet Manager is laid out differently, so don't copy
// columns from one. Meet Manager refuses a file whose publisher (A1) isn't "Hy-Tek, Ltd"; other
// programs that write these files put that there and their own name as the software.

export type HytekGender = "M" | "F" | "X"
/** Free, back, breast, fly, IM / medley relay. */
export type HytekStroke = "A" | "B" | "C" | "D" | "E"

export type HytekEvent = {
  number: number
  gender: HytekGender
  /** Whole race: a 4x50 is 200. */
  distance: number
  stroke: HytekStroke
}

export type HytekSwimmer = {
  id: string
  firstName: string
  lastName: string
  preferredName: string | null
  gender: "M" | "F"
  /** "YYYY-MM-DD". */
  dob: string
  ccsId: string
}

export type HytekEntries = {
  meet: { name: string; facility: string; startDay: string; endDay: string; course: "SCY" | "SCM" | "LCM" }
  team: { code: string; name: string; shortName: string; lsc: string; address: { city: string; state: string } }
  swimmers: HytekSwimmer[]
  /** Seeds are in seconds; null = NT. */
  individuals: Array<{ swimmerId: string; event: HytekEvent; seed: number | null }>
  relays: Array<{ letter: string; event: HytekEvent; seed: number | null; legs: string[] }>
  createdAt: Date
}

const LINE_LENGTH = 128
const COURSE_CODE = { SCY: "Y", SCM: "S", LCM: "L" } as const
/** Letters that don't split into a plain letter and an accent. */
const PLAIN_LETTERS: Record<string, string> = {
  ß: "ss", æ: "ae", Æ: "AE", ø: "o", Ø: "O", œ: "oe", Œ: "OE", ł: "l", Ł: "L", đ: "d", Đ: "D", ı: "i", "’": "'", "‘": "'", "–": "-", "—": "-",
}

/** Hy-Tek files are plain ASCII: "Ríos" → "Rios". */
function ascii(text: string): string {
  return text
    .replace(/[^\x20-\x7e]/g, (ch) => PLAIN_LETTERS[ch] ?? ch)
    .normalize("NFKD")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/\s+/g, " ")
    .trim()
}

/** The two digits closing every line. Matches all 25,489 lines of the sample exports. */
export function hytekChecksum(line: string): string {
  let sum = 0
  for (let i = 0; i < LINE_LENGTH; i++) sum += line.charCodeAt(i) * (i % 2 === 0 ? 1 : 2)
  const value = Math.floor(sum / 21) + 205
  return `${value % 10}${Math.floor(value / 10) % 10}`
}

type Field = [column: number, width: number, value: string | number, align?: "right"]

/** A record with each field at its 1-based column, cut to its width. */
function record(code: string, fields: Field[]): string {
  const chars = Array.from({ length: LINE_LENGTH }, () => " ")
  const put = ([column, width, value, align]: Field) => {
    const text = ascii(String(value)).slice(0, width)
    const start = column - 1 + (align === "right" ? width - text.length : 0)
    for (let i = 0; i < text.length; i++) chars[start + i] = text[i]
  }
  put([1, 2, code])
  fields.forEach(put)
  const line = chars.join("")
  return line + hytekChecksum(line)
}

/** "2027-01-30" → "01302027". */
const hytekDate = (day: string) => `${day.slice(5, 7)}${day.slice(8, 10)}${day.slice(0, 4)}`

/** Age on `onDay`; both "YYYY-MM-DD". */
export function ageOnDay(dob: string, onDay: string): number {
  const years = Number(onDay.slice(0, 4)) - Number(dob.slice(0, 4))
  return onDay.slice(5) < dob.slice(5) ? years - 1 : years
}

/** The event and seed columns E1 and F1 share. */
function eventFields(event: HytekEvent, seed: number | null, course: string): Field[] {
  return [
    // The event's gender, twice; age-group meets write girls / boys in the second.
    [14, 1, event.gender],
    [15, 1, event.gender],
    [16, 6, event.distance, "right"],
    [22, 1, event.stroke],
    // Open: ages 0–109.
    [23, 3, "0", "right"],
    [26, 3, "109", "right"],
    // Entry fee.
    [33, 6, "0.00", "right"],
    // Column 42 is for a letter ("12A"), which our events never have.
    [39, 3, event.number, "right"],
    // A seed converted from another course: none. Then the seed; NT is 0.00.
    [43, 8, "0", "right"],
    [51, 1, course],
    [52, 8, (seed ?? 0).toFixed(2), "right"],
    [60, 1, course],
  ]
}

export function buildHytekEntriesFile(input: HytekEntries): string {
  const { meet, team } = input
  const course = COURSE_CODE[meet.course]
  const meetIds = new Map(input.swimmers.map((s, i) => [s.id, i + 1]))
  const swimmers = new Map(input.swimmers.map((s) => [s.id, s]))

  const created = input.createdAt.toLocaleString("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
  const [createdDate, createdTime] = created.split(", ")

  const lines = [
    record("A1", [
      [3, 2, "02"],
      [5, 25, "Meet Entries"],
      [30, 15, "Hy-Tek, Ltd"],
      [45, 14, "SwimBuzz"],
      [59, 8, createdDate.replace(/\D/g, "")],
      [68, 8, createdTime.replace(/\s/g, " "), "right"],
      [76, 53, team.name],
    ]),
    record("B1", [
      [3, 45, meet.name],
      [48, 45, meet.facility],
      [93, 8, hytekDate(meet.startDay)],
      [101, 8, hytekDate(meet.endDay)],
      // Ages count as of the first day.
      [109, 8, hytekDate(meet.startDay)],
    ]),
    record("B2", [
      [99, 1, course],
      [101, 6, "0.00", "right"],
      [107, 1, course],
      // Every Team Manager 8 file has this; its meaning isn't known.
      [108, 1, "O"],
    ]),
    record("C1", [
      [3, 5, team.code],
      [8, 30, team.name],
      [38, 16, team.shortName],
      [54, 2, team.lsc],
      // Team type: college.
      [120, 3, "COL"],
    ]),
    record("C2", [
      [63, 30, team.address.city],
      [93, 2, team.address.state],
      [105, 3, "USA"],
      // IDs come from an organization other than USA Swimming ("USS").
      [109, 3, "OTH"],
    ]),
  ]

  for (const swimmer of input.swimmers) {
    const meetId = meetIds.get(swimmer.id)!
    lines.push(
      record("D1", [
        [3, 1, swimmer.gender],
        [4, 5, meetId, "right"],
        [9, 20, swimmer.lastName],
        [29, 20, swimmer.firstName],
        [49, 20, swimmer.preferredName ?? ""],
        [70, 14, swimmer.ccsId],
        [89, 8, hytekDate(swimmer.dob)],
        [97, 3, ageOnDay(swimmer.dob, meet.startDay), "right"],
      ])
    )
    for (const entry of input.individuals) {
      if (entry.swimmerId !== swimmer.id) continue
      lines.push(
        record("E1", [
          [3, 1, swimmer.gender],
          [4, 5, meetId, "right"],
          [9, 5, swimmer.lastName],
          ...eventFields(entry.event, entry.seed, course),
        ])
      )
    }
  }

  for (const relay of input.relays) {
    lines.push(
      record("F1", [
        [3, 5, team.code],
        [8, 1, relay.letter],
        [12, 1, "0"],
        [13, 1, relay.event.gender],
        ...eventFields(relay.event, relay.seed, course),
      ]),
      record(
        "F3",
        relay.legs.flatMap((id, i): Field[] => {
          const swimmer = swimmers.get(id)!
          const at = 3 + i * 13
          return [
            [at, 1, swimmer.gender],
            [at + 1, 5, meetIds.get(id)!, "right"],
            [at + 6, 5, swimmer.lastName],
            [at + 11, 1, "F"],
            [at + 12, 1, i + 1],
          ]
        })
      )
    )
  }

  return lines.map((line) => `${line}\r\n`).join("")
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** Team Manager's name for an entries file: "GTSC-GA-Entries-CCS Nationals-09Apr2027-001". */
export function hytekEntriesFileName({ meet, team }: Pick<HytekEntries, "meet" | "team">): string {
  const [year, month, day] = meet.startDay.split("-")
  const name = ascii(meet.name.replace(/[\\/:*?"<>|]+/g, " "))
  return `${team.code}-${team.lsc}-Entries-${name}-${day}${MONTHS[Number(month) - 1]}${year}-001`
}

/** A zip holding one uncompressed ASCII file, which is how Hy-Tek programs exchange entries. */
export function zipSingleFile(filename: string, contents: string, modified: Date): Buffer {
  const name = Buffer.from(ascii(filename), "ascii")
  const data = Buffer.from(contents, "ascii")
  const common = Buffer.alloc(26)
  common.writeUInt16LE(20, 0) // version needed
  common.writeUInt16LE((modified.getUTCHours() << 11) | (modified.getUTCMinutes() << 5) | (modified.getUTCSeconds() >> 1), 6)
  common.writeUInt16LE(((modified.getUTCFullYear() - 1980) << 9) | ((modified.getUTCMonth() + 1) << 5) | modified.getUTCDate(), 8)
  common.writeUInt32LE(crc32(data), 10)
  common.writeUInt32LE(data.length, 14)
  common.writeUInt32LE(data.length, 18)
  common.writeUInt16LE(name.length, 22)

  const local = Buffer.concat([Buffer.from("PK\x03\x04", "latin1"), common, name, data])
  const central = Buffer.concat([
    Buffer.from("PK\x01\x02\x14\x00", "latin1"),
    common,
    Buffer.alloc(14), // no comment or attributes; the file starts at offset 0
    name,
  ])
  const end = Buffer.alloc(22)
  end.write("PK\x05\x06", 0, "latin1")
  end.writeUInt16LE(1, 8)
  end.writeUInt16LE(1, 10)
  end.writeUInt32LE(central.length, 12)
  end.writeUInt32LE(local.length, 16)
  return Buffer.concat([local, central, end])
}
