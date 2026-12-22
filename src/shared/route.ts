// Spansh routes, imported from the site's CSV download. Player data like quests: the main
// process stores it in route.json and ticks rows from journal events (replay and live).

/** What makes a row done, picked from the CSV's columns. */
export type RouteKind = 'bio' | 'body' | 'system'

export interface RouteRow {
  system: string
  body?: string
  species?: string
  /** Every CSV cell, in column order. */
  cells: string[]
  /** When it was done (journal time, or the clock for a manual tick). */
  done?: string
  /** Ticked or unticked by hand: the journal no longer changes it. */
  manual?: boolean
}

export interface Route {
  name: string
  importedAt: string
  kind: RouteKind
  columns: string[]
  rows: RouteRow[]
}

/** The journal fields tickRoute reads. */
export interface RouteEvent {
  timestamp: string
  event: string
  [k: string]: unknown
}

/** The body you're at, followed from the events themselves so a replay needs no reducer state. */
export interface RouteCursor {
  body?: string
  /** Where the organism being sampled was first scanned. */
  sampled?: string
}

const MAX = { bytes: 5_000_000, rows: 5000, columns: 40, cell: 200, name: 120 }

/** RFC 4180: quoted fields, "" inside quotes, CRLF or LF. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows.filter((r) => r.some((x) => x.trim()))
}

const key = (v: string | undefined): string => (v ?? '').trim().replace(/\s+/g, ' ').toLowerCase()

/** "exobiology-Sol-72BFBCE2-F329-11F1-8CCE-F01FAE56E2A2.csv" → "exobiology-Sol". */
export function routeName(fileName: string): string {
  const base = fileName.replace(/^.*[\\/]/, '').replace(/\.csv$/i, '').replace(/-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, '')
  return base.slice(0, MAX.name) || 'Spansh route'
}

export function parseSpanshCsv(text: string, fileName: string, now: string): { route: Route } | { error: string } {
  if (text.length > MAX.bytes) return { error: 'The file is too large for a Spansh route.' }
  const [head, ...body] = parseCsv(text.replace(/^﻿/, ''))
  const columns = (head ?? []).map((c) => c.trim().slice(0, MAX.cell))
  const col = (name: string) => columns.findIndex((c) => key(c) === name)
  const sys = col('system name')
  if (sys < 0) return { error: 'No "System Name" column. Use the CSV download from a Spansh route.' }
  if (columns.length > MAX.columns) return { error: 'The file has too many columns for a Spansh route.' }
  const bodyCol = col('body name')
  const speciesCol = bodyCol >= 0 ? col('landmark subtype') : -1
  const kind: RouteKind = speciesCol >= 0 ? 'bio' : bodyCol >= 0 ? 'body' : 'system'
  const rows: RouteRow[] = []
  for (const r of body.slice(0, MAX.rows)) {
    const cells = columns.map((_, i) => (r[i] ?? '').trim().slice(0, MAX.cell))
    if (!cells[sys]) continue
    rows.push({
      system: cells[sys],
      body: bodyCol >= 0 ? cells[bodyCol] || undefined : undefined,
      species: speciesCol >= 0 ? cells[speciesCol] || undefined : undefined,
      cells
    })
  }
  if (!rows.length) return { error: 'The file has no route rows.' }
  return { route: { name: routeName(fileName), importedAt: now, kind, columns, rows } }
}

function followBody(cur: RouteCursor, e: RouteEvent): void {
  switch (e.event) {
    case 'Location':
    case 'ApproachBody':
    case 'SupercruiseExit':
    case 'Touchdown':
    case 'Disembark':
      if (typeof e.Body === 'string' && e.Body) cur.body = e.Body
      break
    case 'LeaveBody':
    case 'FSDJump':
    case 'CarrierJump':
      cur.body = undefined
  }
}

/**
 * Marks the rows an event completes. Bio and body rows count any time (a scan is done whenever
 * it happened); system rows count only jumps after the import, or an old visit would tick them.
 * Returns true when a row changed.
 */
export function tickRoute(route: Route, e: RouteEvent, cur: RouteCursor): boolean {
  followBody(cur, e)
  let match: (r: RouteRow) => boolean
  if (route.kind === 'bio') {
    if (e.event !== 'ScanOrganic') return false
    if (e.ScanType === 'Log') cur.sampled = cur.body
    if (e.ScanType !== 'Analyse') return false
    // Analyse can be written after you left, even from the next system.
    const from = cur.sampled ?? cur.body
    cur.sampled = undefined
    if (!from) return false
    const species = key(String(e.Species_Localised ?? ''))
    const body = key(from)
    match = (r) => key(r.body) === body && key(r.species) === species
  } else if (route.kind === 'body') {
    if (e.event !== 'Scan' || typeof e.BodyName !== 'string') return false
    const body = key(e.BodyName)
    match = (r) => key(r.body) === body
  } else {
    if ((e.event !== 'FSDJump' && e.event !== 'CarrierJump') || typeof e.StarSystem !== 'string') return false
    if (!(Date.parse(e.timestamp) >= Date.parse(route.importedAt))) return false
    // Every start replays the newest journal: a jump that already ticked a row must not tick the next visit.
    if (route.rows.some((r) => r.done === e.timestamp)) return false
    const system = key(e.StarSystem)
    match = (r) => key(r.system) === system
  }
  let changed = false
  for (const r of route.rows) {
    if (r.done || r.manual || !match(r)) continue
    r.done = e.timestamp
    changed = true
    // One jump is one stop: a route can visit a system twice.
    if (route.kind === 'system') break
  }
  return changed
}

/** Ticks the first row of a new system route when you're already there: no jump will ever tick it. */
export function tickStart(route: Route, system: string | undefined): void {
  if (route.kind === 'system' && system && key(route.rows[0].system) === key(system)) route.rows[0].done = route.importedAt
}

/** A manual tick or untick. The journal leaves the row alone after this. */
export function setRowDone(route: Route, index: number, done: boolean, now: string): Route {
  return { ...route, rows: route.rows.map((r, i) => (i === index ? { ...r, done: done ? now : undefined, manual: true } : r)) }
}

/** The first row not done yet, or -1 when the route is finished. */
export const nextRow = (route: Route): number => route.rows.findIndex((r) => !r.done)

const text = (v: unknown, max: number): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)

/** Re-checks route.json (or IPC input): returns undefined when it isn't a usable route. */
export function sanitizeRoute(v: unknown): Route | undefined {
  if (!v || typeof v !== 'object') return undefined
  const r = v as Record<string, unknown>
  const kind = r.kind === 'bio' || r.kind === 'body' || r.kind === 'system' ? r.kind : undefined
  const importedAt = text(r.importedAt, 40)
  if (!kind || !importedAt || !Array.isArray(r.columns) || !Array.isArray(r.rows)) return undefined
  const columns = r.columns.slice(0, MAX.columns).map((c) => (typeof c === 'string' ? c.slice(0, MAX.cell) : ''))
  const rows: RouteRow[] = []
  for (const x of r.rows.slice(0, MAX.rows)) {
    if (!x || typeof x !== 'object') continue
    const o = x as Record<string, unknown>
    const system = text(o.system, MAX.cell)
    if (!system || !Array.isArray(o.cells)) continue
    const cells: unknown[] = o.cells
    rows.push({
      system,
      body: text(o.body, MAX.cell),
      species: text(o.species, MAX.cell),
      cells: columns.map((_, i) => (typeof cells[i] === 'string' ? (cells[i] as string).slice(0, MAX.cell) : '')),
      done: text(o.done, 40),
      manual: o.manual === true || undefined
    })
  }
  if (!rows.length) return undefined
  return { name: text(r.name, MAX.name) ?? 'Spansh route', importedAt, kind, columns, rows }
}

// EDGalaxy.net results tables (System, Dist., Jumps, Bodies), pasted as the page's HTML or as
// the tab-separated text a browser copies from a selected table. Each listed body is a row.

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const decode = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? m
    const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))
    return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m
  })

/** Table HTML → one line per row, cells split by tabs, so both kinds of paste read the same. */
function htmlToTsv(html: string): string {
  return decode(
    html
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '')
      .replace(/\s+/g, ' ')
      .replace(/<\/t[dh]\s*>/gi, '\t')
      .replace(/<\/tr\s*>/gi, '\n')
      .replace(/<[^>]*>/g, '')
  )
}

// Icon fonts leave private-use characters in copied text.
const clean = (s: string): string => s.replace(/[\uE000-\uF8FF\u200B]/g, '').replace(/\s+/g, ' ').trim()
const LY = /^(\d[\d,]*(?:\.\d+)?)\s*ly$/i
const BODY = /Body\s+(.+?)\s*\(\s*(\d[\d,]*(?:\.\d+)?)\s*ls\s*\)/gi
const plain = (n: string) => n.replace(/,/g, '')

export function parseEdGalaxy(text: string, now: string): { route: Route } | { error: string } {
  if (text.length > MAX.bytes) return { error: 'The table is too large for a route.' }
  const tsv = /<t[dr][\s>]/i.test(text) ? htmlToTsv(text) : text
  const legs: { system: string; dist: string; jumps: string; bodies: { name: string; ls: string }[] }[] = []
  for (const line of tsv.split(/\r?\n/)) {
    const cells = line.split('\t').map(clean)
    // The distance cell ("23 Ly") anchors the row: the system is before it, jumps right after.
    const d = cells.findIndex((c) => LY.test(c))
    if (d < 1) continue
    const system = [...cells.slice(0, d)].reverse().find(Boolean)
    if (!system) continue
    const rest = cells.slice(d + 2).join(' ')
    const bodies = [...rest.matchAll(BODY)].map((m) => ({ name: `${system} ${m[1].trim()}`.slice(0, MAX.cell), ls: plain(m[2]) }))
    legs.push({ system: system.slice(0, MAX.cell), dist: plain(LY.exec(cells[d])![1]), jumps: /^\d+$/.test(cells[d + 1] ?? '') ? cells[d + 1] : '', bodies })
  }
  if (!legs.length) return { error: 'No EDGalaxy table found. Copy the results table (System, Dist., Jumps, Bodies) and try again.' }
  const withBodies = legs.some((l) => l.bodies.length)
  const columns = withBodies
    ? ['System Name', 'Body Name', 'Distance To Arrival', 'Distance (Ly)', 'Jumps']
    : ['System Name', 'Distance (Ly)', 'Jumps']
  const rows: RouteRow[] = []
  for (const l of legs) {
    // The start system (0 Ly, no bodies) has nothing to scan, so a body route leaves it out.
    if (!withBodies) rows.push({ system: l.system, cells: [l.system, l.dist, l.jumps] })
    for (const b of l.bodies) rows.push({ system: l.system, body: b.name, cells: [l.system, b.name, b.ls, l.dist, l.jumps] })
  }
  if (!rows.length) return { error: 'The EDGalaxy table has no rows.' }
  return { route: { name: `EDGalaxy from ${legs[0].system}`.slice(0, MAX.name), importedAt: now, kind: withBodies ? 'body' : 'system', columns, rows: rows.slice(0, MAX.rows) } }
}
