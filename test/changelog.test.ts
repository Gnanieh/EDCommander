import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { compareVersions, noteItems, notesOnStart, notesSince, parseChangelog, updateNotes } from '../src/shared/changelog'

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

describe('updateNotes', () => {
  // What GitHub's releases feed carries: the README changelog section rendered to HTML.
  const HTML = `<ul>
<li>Added a <strong>Check for updates</strong> button &amp; a popup.</li>
<li>Reads <code>Status.json</code>
  more often.</li>
<li><a href="https://example.com">Linked</a> text &lt;b&gt; stays text</li>
</ul>`

  it('turns list items into changelog markup', () => {
    expect(noteItems(HTML)).toEqual([
      'Added a **Check for updates** button & a popup.',
      'Reads `Status.json` more often.',
      'Linked text <b> stays text'
    ])
  })

  it('falls back to paragraphs, then the whole text', () => {
    expect(noteItems('<p>One</p><p>Two &#x2014; &#8212;</p>')).toEqual(['One', 'Two — —'])
    expect(noteItems('Just text')).toEqual(['Just text'])
    expect(noteItems('')).toEqual([])
  })

  it('takes one release as a string, or several, newest first', () => {
    expect(updateNotes(HTML, '0.16.0')).toEqual([{ version: '0.16.0', items: noteItems(HTML) }])
    expect(
      updateNotes([
        { version: '0.16.0', note: '<ul><li>a</li></ul>' },
        { version: '0.17.0', note: '<ul><li>b</li></ul>' },
        { version: 'nightly', note: '<li>c</li>' },
        { version: '0.18.0', note: null },
        'junk'
      ])
    ).toEqual([
      { version: '0.17.0', items: ['b'] },
      { version: '0.16.0', items: ['a'] }
    ])
    expect(updateNotes(null, '0.16.0')).toEqual([])
    expect(updateNotes({ note: 'x' })).toEqual([])
  })
})
