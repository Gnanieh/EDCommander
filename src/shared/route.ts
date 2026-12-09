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
    if (e.event !== 'ScanOrganic' || e.ScanType !== 'Analyse' || !cur.body) return false
    const species = key(String(e.Species_Localised ?? ''))
    const body = key(cur.body)
    match = (r) => key(r.body) === body && key(r.species) === species
  } else if (route.kind === 'body') {
    if (e.event !== 'Scan' || typeof e.BodyName !== 'string') return false
    const body = key(e.BodyName)
    match = (r) => key(r.body) === body
  } else {
    if ((e.event !== 'FSDJump' && e.event !== 'CarrierJump') || typeof e.StarSystem !== 'string') return false
    if (!(Date.parse(e.timestamp) >= Date.parse(route.importedAt))) return false
    const system = key(e.StarSystem)
    match = (r) => key(r.system) === system
  }
  let changed = false
  for (const r of route.rows) {
    if (r.done || r.manual || !match(r)) continue
    r.done = e.timestamp
    changed = true
  }
  return changed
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
