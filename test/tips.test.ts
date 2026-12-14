import { describe, expect, it } from 'vitest'
import { isExternalAllowed } from '../src/main/security'
import { TIPS, TIP_CATEGORIES, linksIn, parseInline, searchTips, tipTexts } from '../src/shared/tips'

const cats = new Set(TIP_CATEGORIES.map(([id]) => id))

describe('tips data', () => {
  it('gives every tip a known category, a unique id, a title, a body and a status', () => {
    const ids = new Set<string>()
    for (const t of TIPS.tips) {
      expect(cats.has(t.category), `${t.id} category ${t.category}`).toBe(true)
      expect(ids.has(t.id), `duplicate id ${t.id}`).toBe(false)
      ids.add(t.id)
      expect(t.title.trim()).not.toBe('')
      expect(t.body.length, `${t.id} has no body`).toBeGreaterThan(0)
      expect(['current', 'check', 'old']).toContain(t.status)
    }
  })

  it('fills every tip category except the patched table', () => {
    for (const [id] of TIP_CATEGORIES) {
      if (id === 'patched') expect(TIPS.patched.length).toBeGreaterThan(0)
      else expect(TIPS.tips.some((t) => t.category === id), id).toBe(true)
    }
  })

  it('only links to https sites the main window will open', () => {
    const urls = [...TIPS.tips.flatMap((t) => tipTexts(t).flatMap(linksIn)), ...TIPS.patched.flatMap((p) => [p.change, p.source].flatMap(linksIn))]
    expect(urls.length).toBeGreaterThan(50)
    for (const u of urls) expect(isExternalAllowed(u), u).toBe(true)
  })

  it('leaves no markdown link half-parsed', () => {
    for (const t of TIPS.tips) for (const s of tipTexts(t)) {
      const plain = parseInline(s).filter((x) => x.t === 'text').map((x) => x.s).join('')
      expect(plain, t.id).not.toMatch(/\]\(https?:/)
    }
  })
})

describe('parseInline', () => {
  it('splits bold, code and links from plain text', () => {
    expect(parseInline('Fly **fast** to [Sol](https://inara.cz/x) and run `npm`.')).toEqual([
      { t: 'text', s: 'Fly ' },
      { t: 'b', s: 'fast' },
      { t: 'text', s: ' to ' },
      { t: 'link', s: 'Sol', href: 'https://inara.cz/x' },
      { t: 'text', s: ' and run ' },
      { t: 'code', s: 'npm' },
      { t: 'text', s: '.' }
    ])
  })

  it('leaves stray markers as text', () => {
    expect(parseInline('a ** b')).toEqual([{ t: 'text', s: 'a ** b' }])
  })
})

describe('searchTips', () => {
  it('matches every word anywhere in a tip, ignoring case and link targets', () => {
    expect(searchTips(TIPS.tips, 'jameson diaguandri').map((t) => t.id)).toContain('jameson-crash-site')
    expect(searchTips(TIPS.tips, 'https')).toEqual([])
    expect(searchTips(TIPS.tips, '  ')).toBe(TIPS.tips)
  })
})
