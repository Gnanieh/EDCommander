// Farming and general tips for the Tips tab. The text lives in data/tips.json, so tips can be
// edited without touching code. docs/TIPS-DRAFT.md keeps the research notes behind them.
import tipsData from './data/tips.json'

export type TipStatus = 'current' | 'check' | 'old'

/** A tip body is paragraphs and lists. Text may use **bold**, `code` and [links](https://…). */
export type TipBlock = { p: string } | { ul: string[] } | { ol: string[] }

export interface Tip {
  id: string
  category: string
  /** Sub-heading inside a category, such as Raw or Manufactured. */
  group?: string
  title: string
  body: TipBlock[]
  rate?: string
  source?: string
  /** Date of the newest source that still backs the tip. */
  confirmed?: string
  status: TipStatus
  /** Why the status is what it is, or what to watch out for. */
  note?: string
}

/** A method that was patched out, removed or nerfed. */
export interface Patched {
  what: string
  change: string
  when: string
  source: string
}

export interface TipsData {
  researched: string
  tips: Tip[]
  patched: Patched[]
}

export const TIPS = tipsData as TipsData

/** Sub-tabs, in order. `patched` shows the patched-out table rather than tips. */
export const TIP_CATEGORIES: [string, string][] = [
  ['recent', 'Recent changes'],
  ['credits', 'Credits'],
  ['materials', 'Materials'],
  ['onfoot', 'On-foot materials'],
  ['guardian', 'Guardian & Thargoid'],
  ['exobio', 'Exobiology'],
  ['mining', 'Mining'],
  ['trading', 'Trading'],
  ['combat', 'Combat'],
  ['ranks', 'Ranks & reputation'],
  ['engineers', 'Engineers'],
  ['arx', 'ARX'],
  ['general', 'General'],
  ['patched', 'Patched & nerfed']
]

export const STATUS_LABEL: Record<TipStatus, string> = { current: 'Current', check: 'Check', old: 'Old' }

export const STATUS_HELP: Record<TipStatus, string> = {
  current: 'Backed by an official note or a source from the last 6 months',
  check: 'Sources are older, disagree, or a recent update may have changed it. Verify in game',
  old: 'Patched, nerfed or replaced'
}

export type Inline = { t: 'text' | 'b' | 'code'; s: string } | { t: 'link'; s: string; href: string }

/** Splits tip text into plain text, **bold**, `code` and [label](https://…) links. */
export function parseInline(text: string): Inline[] {
  const out: Inline[] = []
  for (const part of text.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g)) {
    if (!part) continue
    const link = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/)
    if (link) out.push({ t: 'link', s: link[1], href: link[2] })
    else if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) out.push({ t: 'b', s: part.slice(2, -2) })
    else if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) out.push({ t: 'code', s: part.slice(1, -1) })
    else out.push({ t: 'text', s: part })
  }
  return out
}

/** All link targets in a piece of tip text. */
export function linksIn(text: string | undefined): string[] {
  if (!text) return []
  return parseInline(text).flatMap((x) => (x.t === 'link' ? [x.href] : []))
}

/** Every piece of text in a tip, for search and link checks. */
export function tipTexts(t: Tip): string[] {
  const body = t.body.flatMap((b) => ('p' in b ? [b.p] : 'ul' in b ? b.ul : b.ol))
  return [t.title, t.group ?? '', ...body, t.rate ?? '', t.source ?? '', t.confirmed ?? '', t.note ?? ''].filter(Boolean)
}

/** Tips whose text contains every word of the query, case-insensitively. */
export function searchTips(tips: Tip[], query: string): Tip[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return tips
  return tips.filter((t) => {
    const hay = tipTexts(t).join(' ').replace(/\]\([^)]*\)/g, ']').toLowerCase()
    return words.every((w) => hay.includes(w))
  })
}
