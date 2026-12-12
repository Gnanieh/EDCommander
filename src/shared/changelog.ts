// Update notes, read from the README's "## Changelog" section (bundled at build time).
// The release script turns "### Unreleased" into "### <version> (<date>)" before it builds,
// so a release carries its own notes.

export interface Release {
  /** "0.13.0", or "Unreleased" in a build made between releases. */
  version: string
  date?: string
  items: string[]
}

/** Every "### <version> (<date>)" section under "## Changelog", newest first as written. */
export function parseChangelog(md: string): Release[] {
  const lines = md.split(/\r?\n/)
  const start = lines.findIndex((l) => /^##\s+Changelog\s*$/.test(l))
  if (start < 0) return []
  const out: Release[] = []
  let cur: Release | undefined
  for (const line of lines.slice(start + 1)) {
    if (/^##\s/.test(line)) break
    const h = line.match(/^###\s+(\S+)(?:\s+\((\d{4}-\d{2}-\d{2})\))?\s*$/)
    if (h) {
      cur = { version: h[1], date: h[2], items: [] }
      out.push(cur)
      continue
    }
    const item = line.match(/^[-*]\s+(.*)$/)
    if (cur && item) cur.items.push(item[1].trim())
    // A wrapped line continues the item above it.
    else if (cur?.items.length && /^\s+\S/.test(line)) cur.items[cur.items.length - 1] += ' ' + line.trim()
  }
  return out.filter((r) => r.items.length)
}

const parts = (v: string) => v.split('.').map((n) => Number.parseInt(n, 10) || 0)

/** Compares "0.12.0" and "0.13.1" numerically: negative when a is older. */
export function compareVersions(a: string, b: string): number {
  const x = parts(a)
  const y = parts(b)
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0)
    if (d) return d
  }
  return 0
}

const isVersion = (v: string) => /^\d+(\.\d+)*$/.test(v)

/**
 * The releases a player hasn't seen: newer than `since`, up to and including `current`.
 * Without `since` (updated from a version that didn't record it), just the current one.
 */
export function notesSince(all: Release[], current: string, since?: string): Release[] {
  return all.filter((r) => isVersion(r.version) && compareVersions(r.version, current) <= 0 && (since ? compareVersions(r.version, since) > 0 : compareVersions(r.version, current) === 0))
}

/** What the main process tells the window at start-up. */
export interface NotesState {
  current: string
  /** Set when this is the first start after an update: the version the player last had, if known. */
  updatedFrom?: string
  /** True on the first start after an update, until the player closes the notes. */
  show: boolean
}

/**
 * Whether to show the notes at start-up. `lastSeen` is the version whose notes were last closed;
 * `hadSettings` says the app ran here before. A fresh install shows nothing, and an update from
 * 0.12.0 or older (which kept no version) shows the current notes once.
 */
export function notesOnStart(current: string, lastSeen: string | undefined, hadSettings: boolean): NotesState {
  if (lastSeen) return { current, updatedFrom: lastSeen, show: compareVersions(current, lastSeen) > 0 }
  return { current, show: hadSettings }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? m
    const n = e[1] === 'x' || e[1] === 'X' ? Number.parseInt(e.slice(2), 16) : Number.parseInt(e.slice(1), 10)
    return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m
  })
}

/**
 * One release's notes as GitHub serves them to the updater: the README changelog rendered to HTML.
 * Gives back the list items as plain text in the changelog's own markup (`code`, **bold**), so the
 * window shows them with the same renderer as the bundled notes and never renders downloaded HTML.
 */
export function noteItems(html: string): string[] {
  const text = (frag: string) =>
    decode(
      frag
        .replace(/<code>([\s\S]*?)<\/code>/gi, (_m, c: string) => '`' + c.replace(/<[^>]*>/g, '') + '`')
        .replace(/<(strong|b)>([\s\S]*?)<\/\1>/gi, (_m, _t, c: string) => '**' + c + '**')
        .replace(/<[^>]*>/g, '')
    )
      .replace(/\s+/g, ' ')
      .trim()
  const blocks = [...html.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map((m) => m[1])
  const parts = blocks.length ? blocks : [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => m[1])
  const items = (parts.length ? parts : [html]).map(text).filter(Boolean)
  return items.slice(0, 40)
}

/**
 * The updater's `releaseNotes`: one HTML string for the newest release, or a list of
 * { version, note } for every release since yours. Unknown shapes give nothing.
 */
export function updateNotes(notes: unknown, version?: string): Release[] {
  if (typeof notes === 'string') {
    const items = noteItems(notes)
    return items.length && version ? [{ version, items }] : []
  }
  if (!Array.isArray(notes)) return []
  const out: Release[] = []
  for (const n of notes.slice(0, 20)) {
    if (!n || typeof n !== 'object') continue
    const { version: v, note } = n as { version?: unknown; note?: unknown }
    if (typeof v !== 'string' || !isVersion(v) || typeof note !== 'string') continue
    const items = noteItems(note)
    if (items.length) out.push({ version: v, items })
  }
  return out.sort((a, b) => compareVersions(b.version, a.version))
}
