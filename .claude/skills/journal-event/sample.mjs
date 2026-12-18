// Prints real samples of one journal event from your Elite Dangerous journals, with a field summary.
//
//   node .claude/skills/journal-event/sample.mjs <Event> [samples=3]
//
// Folder: $ED_JOURNAL_DIR, else the game's default folder. Arrays are cut to 3 items.
// Your FID and commander name, other players' names and chat text are redacted (best effort).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const [name, max = '3'] = process.argv.slice(2)
if (!name) {
  console.error('Usage: node sample.mjs <Event> [samples=3]')
  process.exit(1)
}
const dir = process.env.ED_JOURNAL_DIR || join(homedir(), 'Saved Games', 'Frontier Developments', 'Elite Dangerous')
if (!existsSync(dir)) {
  console.error(`No journal folder at ${dir}. Set ED_JOURNAL_DIR.`)
  process.exit(1)
}

// Keys whose values identify the account, name other players or hold chat text.
const SECRET = new Set([
  'FID', 'Commander', 'Captain', 'Crew', 'Others', 'Interdictor', 'Interdicted', 'Victim', 'KillerName',
  'From', 'From_Localised', 'To', 'To_Localised', 'Message', 'Message_Localised'
])
// Events where "Name" is a player's name.
const PLAYER = new Set([
  'Commander', 'Friends', 'WingAdd', 'WingInvite', 'CrewMemberJoins', 'CrewMemberQuits', 'CrewMemberRoleChange', 'KickCrewMember', 'Died'
])

function clean(v, ev) {
  if (Array.isArray(v)) {
    const head = v.slice(0, 3).map((x) => clean(x, ev))
    return v.length > 3 ? [...head, `... ${v.length - 3} more`] : head
  }
  if (v && typeof v === 'object') {
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => [k, x != null && (SECRET.has(k) || (k === 'Name' && PLAYER.has(ev))) ? '<redacted>' : clean(x, ev)])
    )
  }
  if (typeof v === 'string' && /\$cmdr_decorate|\bCMDR /i.test(v)) return '<redacted>'
  return v
}

const files = readdirSync(dir)
  .filter((f) => /^Journal\..*\.log$/.test(f))
  .map((f) => ({ f, t: statSync(join(dir, f)).mtimeMs }))
  .sort((a, b) => b.t - a.t)

let count = 0
let first = ''
let last = ''
const fields = new Map() // key -> { n, types }
const shapes = new Map() // sorted top-level keys -> { n, sample }

for (const { f } of files) {
  // Newest first, so each shape keeps its newest sample.
  const lines = readFileSync(join(dir, f), 'utf8').split(/\r?\n/).reverse()
  for (const line of lines) {
    if (!line.includes(`"${name}"`)) continue
    let e
    try {
      e = JSON.parse(line)
    } catch {
      continue
    }
    if (e.event !== name) continue
    count++
    if (!first || e.timestamp < first) first = e.timestamp
    if (!last || e.timestamp > last) last = e.timestamp
    for (const [k, v] of Object.entries(e)) {
      const fld = fields.get(k) ?? { n: 0, types: new Set() }
      fld.n++
      fld.types.add(Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v)
      fields.set(k, fld)
    }
    const key = Object.keys(e).sort().join(',')
    const shape = shapes.get(key) ?? { n: 0, sample: e }
    shape.n++
    shapes.set(key, shape)
  }
}

if (!count) {
  console.log(`No "${name}" events in ${files.length} journals in ${dir}.`)
  process.exit(0)
}

console.log(`${name}: ${count} events in ${files.length} journals, ${first} to ${last}\n`)
console.log(`Fields (events that have it, of ${count}):`)
const width = Math.max(...[...fields.keys()].map((k) => k.length))
for (const [k, { n, types }] of [...fields].sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]))) {
  console.log(`  ${k.padEnd(width)}  ${String(n).padStart(String(count).length)}  ${[...types].join('|')}`)
}
const top = [...shapes.values()].sort((a, b) => b.n - a.n)
const shown = top.slice(0, Math.max(1, Number(max) || 3))
console.log(`\n${top.length} field sets. Newest sample of the ${shown.length} most common:`)
for (const { n, sample } of shown) {
  console.log(`\n--- ${n} events with these fields`)
  console.log(JSON.stringify(clean(sample, name), null, 1))
}
