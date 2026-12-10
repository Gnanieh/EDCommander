import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { compareVersions, notesOnStart, notesSince, parseChangelog } from '../src/shared/changelog'

const MD = `# App

## Roadmap

### Not a release

- ignored

## Changelog

### Unreleased

- Next thing with \`code\`

### 0.13.0 (2026-12-11)

- Waypoints
- Update notes, wrapped
  onto a second line

### 0.12.0 (2026-12-10)

- Faster start-up

### 0.9.10 (2026-12-01)

- Old

## Licence

- not a note
`

describe('changelog', () => {
  it('reads each release under ## Changelog, joining wrapped lines', () => {
    const r = parseChangelog(MD)
    expect(r.map((x) => x.version)).toEqual(['Unreleased', '0.13.0', '0.12.0', '0.9.10'])
    expect(r[1]).toEqual({ version: '0.13.0', date: '2026-12-11', items: ['Waypoints', 'Update notes, wrapped onto a second line'] })
    expect(r[0].date).toBeUndefined()
  })

  it('leaves out an empty Unreleased section', () => {
    expect(parseChangelog('## Changelog\n\n### Unreleased\n\n_Nothing yet._\n\n### 1.0.0 (2026-01-01)\n\n- One\n').map((r) => r.version)).toEqual(['1.0.0'])
  })

  it('compares versions as numbers', () => {
    expect(compareVersions('0.9.10', '0.10.0')).toBeLessThan(0)
    expect(compareVersions('0.13.0', '0.12.9')).toBeGreaterThan(0)
    expect(compareVersions('1.0', '1.0.0')).toBe(0)
  })

  it('lists the releases since the one you had', () => {
    const r = parseChangelog(MD)
    expect(notesSince(r, '0.13.0', '0.9.10').map((x) => x.version)).toEqual(['0.13.0', '0.12.0'])
    expect(notesSince(r, '0.13.0', '0.12.0').map((x) => x.version)).toEqual(['0.13.0'])
    expect(notesSince(r, '0.13.0').map((x) => x.version)).toEqual(['0.13.0'])
    expect(notesSince(r, '0.12.0', '0.12.0')).toEqual([])
  })

  it('shows the notes once after an update, never on a fresh install', () => {
    expect(notesOnStart('0.13.0', '0.12.0', true)).toEqual({ current: '0.13.0', updatedFrom: '0.12.0', show: true })
    expect(notesOnStart('0.13.0', '0.13.0', true).show).toBe(false)
    expect(notesOnStart('0.12.0', '0.13.0', true).show).toBe(false)
    expect(notesOnStart('0.13.0', undefined, true)).toEqual({ current: '0.13.0', show: true })
    expect(notesOnStart('0.13.0', undefined, false).show).toBe(false)
  })

  it('reads the real README', () => {
    const r = parseChangelog(readFileSync('README.md', 'utf8'))
    expect(r.find((x) => x.version === '0.12.0')?.items.length).toBe(2)
    expect(r.at(-1)?.version).toBe('0.1.0')
    expect(r.every((x) => x.version === 'Unreleased' || /^\d+\.\d+\.\d+$/.test(x.version))).toBe(true)
  })
})
