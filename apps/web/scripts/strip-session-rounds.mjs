/**
 * Drop a "(Prelim/Final)"-style note from stored order-of-events session labels ("Friday (Prelim/Final)"
 * → "Friday"), as the packet parser now does on import. A label naming one round ("Day 1 Prelims")
 * stays, since it tells sessions apart. Only Meet.eventOrder's session labels change.
 * Read-only unless --apply.
 *
 *   node --env-file=.env scripts/strip-session-rounds.mjs           Dry run: lists what would change.
 *   node --env-file=.env scripts/strip-session-rounds.mjs --apply   Saves it.
 */
import { PrismaClient } from "@prisma/client"

// Keep in step with BOTH_ROUNDS_SUFFIX in pdf_parsers/packet_parse.py.
const BOTH_ROUNDS_SUFFIX =
  /\s*[([]\s*(?:prelims?\s*[/&,]\s*finals?|finals?\s*[/&,]\s*prelims?|prelims?\s+(?:and|&)\s+finals?)\s*[)\]]\s*$/i

const apply = process.argv.includes("--apply")
const prisma = new PrismaClient()

const strip = (label) => label.replace(BOTH_ROUNDS_SUFFIX, "").trim() || label

try {
  const meets = await prisma.meet.findMany({
    where: { NOT: { eventOrder: { equals: null } } },
    select: { id: true, name: true, season: true, eventOrder: true },
  })
  let changed = 0
  for (const meet of meets) {
    const sessions = meet.eventOrder?.sessions
    if (!Array.isArray(sessions) || !sessions.some((s) => typeof s?.label === "string" && strip(s.label) !== s.label)) {
      continue
    }
    const next = {
      ...meet.eventOrder,
      sessions: sessions.map((s) => (typeof s?.label === "string" ? { ...s, label: strip(s.label) } : s)),
    }
    console.log(
      `${meet.season} ${meet.name} (${meet.id}):`,
      sessions.map((s) => s.label).join(", "),
      "→",
      next.sessions.map((s) => s.label).join(", "),
    )
    if (apply) await prisma.meet.update({ where: { id: meet.id }, data: { eventOrder: next } })
    changed += 1
  }
  console.log(`${changed} meet(s) ${apply ? "updated" : "would change (dry run; add --apply to save)"}.`)
} finally {
  await prisma.$disconnect()
}
