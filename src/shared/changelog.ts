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
