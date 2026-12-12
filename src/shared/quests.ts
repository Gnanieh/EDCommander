// Personal quests: the app writes a prompt about the commander, the player gives it to any LLM,
// and the reply's JSON block comes back in as a step-by-step goal tracker. No API calls: the
// player copies and pastes. Steps with a `track` tick themselves off from the journal state.
import type { CommanderState } from './types'
import { activeBuilds, buildName, buildNeeds } from './colony'
import { blueprintName, findMaterial, findShipType, isCosmetic, MATERIAL_CAP, materialInfo, moduleName, normName, shipName, slotInfo } from './names'
import { RANK_LABELS, RANK_NAMES, RANK_ORDER, rankName, repLabel } from './ranks'

export const QUEST_FORMAT = 1

export type QuestTrack =
  | { kind: 'material'; material: string; count: number }
  | { kind: 'engineer'; engineer: string; grade: number }
  | { kind: 'rank'; rank: string; level: number }
  | { kind: 'credits'; amount: number }
  | { kind: 'ship'; ship: string }
  | { kind: 'cargo'; commodity: string; count: number }

export interface QuestStep {
  id: string
  title: string
  detail?: string
  where?: string
  /** Outcomes read from the journals. The step counts as done once all of them are met. */
  needs?: QuestTrack[]
  /** Ticked by hand. */
  done?: boolean
}

export interface Quest {
  id: string
  template: string
  title: string
  summary?: string
  createdAt: string
  steps: QuestStep[]
}

// ---- templates ----

export interface QuestInput {
  id: string
  label: string
  placeholder?: string
  /** A list to choose from (fixed, or built from the commander's state); free text otherwise. */
  options?: [string, string][] | ((s: CommanderState) => [string, string][])
  required?: boolean
}

export interface QuestTemplate {
  id: string
  title: string
  blurb: string
  inputs?: QuestInput[]
  ask: (v: Record<string, string>, s: CommanderState) => string
}

type Ship = CommanderState['ships'][string]

const curShip = (s: CommanderState) => (s.currentShipId != null ? s.ships[String(s.currentShipId)] : undefined)

const shipLabel = (x: Ship) => [shipName(x.type), x.name ? `“${x.name}”` : '', x.ident ? x.ident : ''].filter(Boolean).join(' ')

/** Owned ships, the one you're flying first: [ship id, label]. */
export function ownedShipOptions(s: CommanderState): [string, string][] {
  return Object.values(s.ships)
    .sort((a, b) => (b.id === s.currentShipId ? 1 : 0) - (a.id === s.currentShipId ? 1 : 0) || shipName(a.type).localeCompare(shipName(b.type)))
    .map((x) => [String(x.id), `${shipLabel(x)}${x.id === s.currentShipId ? ' (flying now)' : x.station ?? x.system ? ` (at ${x.station ?? x.system})` : ''}`])
}

/** Colonisation builds under way, the latest first: [MarketID, name and system]. */
export function buildOptions(s: CommanderState): [string, string][] {
  return activeBuilds(s).map((b) => {
    const system = s.stations[String(b.marketId)]?.system
    return [String(b.marketId), `${buildName(b, s)}${system ? ` (${system})` : ''}`]
  })
}

export const ROLES: [string, string][] = [
  ['combat', 'Combat: bounty hunting and conflict zones'],
  ['ax', 'AX combat: Thargoids'],
  ['exploration', 'Exploration'],
  ['exobiology', 'Exobiology'],
  ['mining', 'Laser mining'],
  ['coremining', 'Core mining'],
  ['trading', 'Trading'],
  ['passengers', 'Passengers'],
  ['rescue', 'Rescue and evacuation'],
  ['allround', 'All-rounder']
]

export function inputOptions(i: QuestInput, s: CommanderState): [string, string][] | undefined {
  return typeof i.options === 'function' ? i.options(s) : i.options
}

/** The values the prompt is built from: what was typed or picked, with each list defaulting to its first entry. */
export function templateValues(t: QuestTemplate, v: Record<string, string>, s: CommanderState): Record<string, string> {
  const out: Record<string, string> = {}
  for (const i of t.inputs ?? []) {
    const opts = inputOptions(i, s)
    const given = (v[i.id] ?? '').trim()
    out[i.id] = opts && !opts.some(([k]) => k === given) ? opts[0]?.[0] ?? '' : given
  }
  return out
}

/** The first required field that's still empty, if any. */
export const missingInput = (t: QuestTemplate, v: Record<string, string>): QuestInput | undefined => (t.inputs ?? []).find((i) => i.required && !v[i.id])

/** A ship's modules, one per line, with engineering. Empty when the journals never had its loadout. */
export function shipFit(sh: Ship): string[] {
  return sh.modules
    .filter((m) => !isCosmetic(m.item))
    .map((m) => ({ m, si: slotInfo(m.slot) }))
    .sort((a, b) => a.si.group.localeCompare(b.si.group) || a.si.order - b.si.order)
    .map(({ m, si }) => {
      const e = m.eng
      const eng = e ? ` [${blueprintName(e.blueprint)} G${e.level}${e.experimental ? ` + ${e.experimental}` : ''}]` : ''
      const slot = si.group === 'Optional' ? `Optional ${si.label.toLowerCase()}` : si.group === 'Hardpoints' ? `${si.label} hardpoint` : si.label
      return `- ${slot}: ${moduleName(m.item)}${eng}`
    })
}

export const QUEST_TEMPLATES: QuestTemplate[] = [
  {
    id: 'outfit-ship',
    title: 'Outfit a ship',
    blurb: 'A full fit for one of your ships and a role: every module to buy, where to buy it, and the engineering to follow.',
    inputs: [
      { id: 'ship', label: 'Which ship?', options: ownedShipOptions, required: true },
      { id: 'role', label: 'What for?', options: ROLES, required: true },
      { id: 'notes', label: 'Anything else?', placeholder: 'e.g. budget 80 million, keep the cargo rack, no Guardian modules' }
    ],
    ask: (v, s) => {
      const sh = s.ships[v.ship]
      const role = ROLES.find(([k]) => k === v.role)?.[1] ?? v.role
      const name = sh ? shipName(sh.type) : 'ship'
      const fit = sh ? shipFit(sh) : []
      const where = sh && sh.id !== s.currentShipId && (sh.station ?? sh.system) ? ` It's stored at ${sh.station ?? sh.system}.` : ''
      const now = !sh
        ? ''
        : sh.id === s.currentShipId
          ? ' It is the ship I am flying now; its fit is listed above.'
          : fit.length
            ? `${where} Its current fit:\n${fit.join('\n')}\n`
            : `${where} My journals don't have its current fit, so assume it is stock.`
      return `Outfit my ${name} for ${role}.${now}${v.notes ? ` Also: ${v.notes}.` : ''}
Give me a complete fit for that role: every core, optional and utility module and weapon, with class and rating, within what I can afford. Say which modules to keep, which to replace, and which station types or systems near me sell them (or Guardian/Human Tech Brokers where needed). Then list the engineering for the new fit in order of impact, using the engineers I have unlocked. Make each purchase trip or refit one step, and add a credits step if I need to save up first.`
    }
  },
  {
    id: 'engineer-ship',
    title: 'Engineer my ship',
    blurb: 'An upgrade path for the ship you are flying: which modules to engineer, with whom, and the materials to gather first.',
    inputs: [{ id: 'role', label: 'What is the ship for?', placeholder: 'e.g. bounty hunting in high-intensity RES, long-range exploration' }],
    ask: (v, s) => {
      const sh = curShip(s)
      const name = sh ? shipName(sh.type) : 'my current ship'
      return `Plan the engineering upgrades for my ${name}${v.role ? ` for ${v.role}` : ''}. Work from the modules and engineering it has now, the engineers I have unlocked and the materials I already hold. Put the biggest gains first, and include steps to gather any materials I'm short of, with where to get them.`
    }
  },
  {
    id: 'unlock-engineers',
    title: 'Unlock engineers',
    blurb: 'Which engineers to unlock next for what you fly, and the invitation and unlock tasks for each.',
    inputs: [{ id: 'focus', label: 'Anything to focus on?', placeholder: 'e.g. weapons, FSD range, Odyssey suit engineers' }],
    ask: (v) =>
      `Tell me which engineers to unlock next${v.focus ? `, focusing on ${v.focus}` : ''}, given the ones I have and how I play. For each, give the invitation and unlock requirements as separate steps, in the order that wastes the least travel.`
  },
  {
    id: 'rank',
    title: 'Rank up',
    blurb: 'The quickest route to a higher rank in one of the pilot or navy ranks, using the ships you own.',
    inputs: [{ id: 'rank', label: 'Which rank?', options: RANK_ORDER.filter((r) => r !== 'CQC').map((r) => [r, RANK_LABELS[r] ?? r]), required: true }],
    ask: (v, s) => {
      const r = s.ranks[v.rank]
      const now = r ? `I'm ${rankName(v.rank, r.rank)} (${r.progress}% to the next rank). ` : ''
      return `${now}Give me the fastest realistic path to raise my ${RANK_LABELS[v.rank] ?? v.rank} rank, as far as is sensible in one plan, using the ships I own. Include a rank step for each milestone.`
    }
  },
  {
    id: 'credits',
    title: 'Earn credits',
    blurb: 'A money-making plan for the ships and ranks you have now, towards a target you set.',
    inputs: [{ id: 'target', label: 'Target', placeholder: 'e.g. 500 million credits for a Fleet Carrier', required: true }],
    ask: (v) =>
      `Give me a money-making plan to reach ${v.target}, using the ships, ranks and unlocks I have now. Say what to buy or refit first if it pays for itself, and include a credits step for each milestone.`
  },
  {
    id: 'new-ship',
    title: 'Get a new ship',
    blurb: 'Buy and fit a ship you want: the credits, ranks or permits needed, the build, and what to engineer.',
    inputs: [{ id: 'ship', label: 'Which ship, and for what?', placeholder: 'e.g. Python Mk II for combat', required: true }],
    ask: (v) =>
      `I want this ship: ${v.ship}. Plan how to get it: credits, ranks or permits I still need, where to buy it, a solid fit for the role, and the first engineering to do. Include a ship step for buying it.`
  },
  {
    id: 'supply-build',
    title: 'Supply a build',
    blurb: 'A buying and hauling plan for a colonisation build you are working on: what to buy, which markets sell it, and one step per trip.',
    inputs: [
      { id: 'build', label: 'Which build?', options: buildOptions, required: true },
      { id: 'notes', label: 'Anything else?', placeholder: 'e.g. large pads only, I have a fleet carrier, avoid Thargoid space' }
    ],
    ask: (v, s) => {
      const b = s.builds[v.build]
      if (!b) return 'Plan how to supply a colonisation build. My journals have no build yet, so give the general approach.'
      const need = buildNeeds(b, s)
      const system = s.stations[String(b.marketId)]?.system
      const goods = need.goods.filter((g) => g.left).map((g) => `- ${g.label}: ${n(g.left)} t${g.inHold ? ` (${n(Math.min(g.inHold, g.left))} t already in my hold)` : ''}`)
      const more = [need.cap ? `My ship carries ${n(need.cap)} t a load, so that is about ${n(need.trips ?? 0)} trips.` : '', v.notes ? `Also: ${v.notes}.` : ''].filter(Boolean)
      return `Plan how to supply my colonisation build "${buildName(b, s)}"${system ? ` in ${system}` : ''}. It is ${Math.round(b.progress * 100)}% done and still needs, in tonnes:
${goods.length ? goods.join('\n') : '- nothing: check whether it is complete'}
${more.length ? `${more.join(' ')}\n` : ''}For each good, say which station economies usually sell it (for example refinery, industrial or extraction) so I can find a market near the build on Inara or Spansh. Group the goods into full loads and make each trip one step, with a cargo need for the whole load (tonnes to have in the hold). If two trips carry the same goods, put the cargo needs only on the first one: I tick the rest by hand.`
    }
  },
  {
    id: 'custom',
    title: 'My own goal',
    blurb: 'Describe any goal in your own words and get it broken down into steps.',
    inputs: [{ id: 'goal', label: 'Your goal', placeholder: 'e.g. get Guardian FSD booster and a Guardian weapon set', required: true }],
    ask: (v) => `My goal: ${v.goal}. Break it down into concrete steps I can follow in order, using what I already have.`
  }
]

// ---- prompt ----

const n = (v: number) => Math.round(v).toLocaleString('en-GB')

/** What the LLM needs to know about the commander. No commander name or Frontier ID. */
export function commanderBrief(s: CommanderState): string {
  const out: string[] = []
  const c = s.commander
  out.push(`Game: Elite Dangerous${c.odyssey ? ' (Odyssey)' : c.horizons ? ' (Horizons)' : ''}${c.gameVersion ? `, version ${c.gameVersion}` : ''}`)
  if (c.credits != null) out.push(`Credits: ${n(c.credits)}`)
  const L = s.location
  if (L.system) out.push(`Location: ${L.system}${L.docked && L.station ? `, docked at ${L.station}` : ''}`)

  const ranks = RANK_ORDER.filter((r) => s.ranks[r]).map((r) => `${RANK_LABELS[r] ?? r} ${rankName(r, s.ranks[r].rank)} (${s.ranks[r].progress}%)`)
  if (ranks.length) out.push(`Ranks: ${ranks.join('; ')}`)
  const rep = Object.entries(s.reputation).map(([k, v]) => `${k} ${repLabel(v)}`)
  if (rep.length) out.push(`Superpower reputation: ${rep.join('; ')}`)
  if (s.powerplay) out.push(`Powerplay: pledged to ${s.powerplay.power}, rank ${s.powerplay.rank}`)

  const cur = curShip(s)
  if (cur) {
    out.push('', `Current ship: ${shipName(cur.type)}${cur.maxJump ? `, ${cur.maxJump.toFixed(1)} LY jump` : ''}${cur.cargoCap ? `, ${cur.cargoCap} t cargo` : ''}${cur.rebuy ? `, rebuy ${n(cur.rebuy)}` : ''}`)
    out.push(...shipFit(cur))
  }
  const others = Object.values(s.ships).filter((x) => x.id !== cur?.id)
  if (others.length) out.push('', `Other ships: ${others.map((x) => `${shipName(x.type)}${x.station ?? x.system ? ` (at ${x.station ?? x.system})` : ''}`).join('; ')}`)

  const eng = Object.values(s.engineers)
  if (eng.length) {
    const unlocked = eng.filter((e) => e.progress === 'Unlocked').map((e) => `${e.name} G${e.rank ?? 0}${(e.rank ?? 0) < 5 && e.rankProgress ? ` (${e.rankProgress}% to next)` : ''}`)
    const other = eng.filter((e) => e.progress !== 'Unlocked').map((e) => `${e.name} (${e.progress})`)
    out.push('')
    if (unlocked.length) out.push(`Engineers unlocked: ${unlocked.join('; ')}`)
    if (other.length) out.push(`Engineers not unlocked yet: ${other.join('; ')}`)
  }

  const mats: string[] = []
  for (const [type, list] of Object.entries(s.materials)) {
    const items = Object.entries(list)
      .map(([k, v]) => {
        const info = materialInfo(k)
        return `${info?.name ?? s.materialLabels[k] ?? k} ${v}/${MATERIAL_CAP[info?.grade ?? 0] ?? '?'}`
      })
      .sort()
    if (items.length) mats.push(`${type} materials (held/cap): ${items.join(', ')}`)
  }
  if (mats.length) out.push('', ...mats)
  if (s.cargo.items.length) out.push('', `Cargo: ${s.cargo.items.map((i) => `${i.label} ${i.count} t`).join(', ')}`)
  return out.join('\n')
}

const RANK_LADDERS = ['Combat', 'Trade', 'Explore', 'Soldier', 'Exobiologist', 'Federation', 'Empire']
  .map((r) => `${r}: ${RANK_NAMES[r].map((x, i) => `${i}=${x}`).join(', ')}`)
  .join('\n')

export function questPrompt(t: QuestTemplate, values: Record<string, string>, s: CommanderState): string {
  return `You are an experienced Elite Dangerous player helping me plan. Here is my commander, read from my game journals today:

${commanderBrief(s)}

${t.ask(templateValues(t, values, s), s)}

Use current game mechanics. The game changes often and your knowledge may be out of date: if you are not sure something still works, say so in that step's detail. Name engineers, blueprints and materials exactly. Name a system or station only when you are sure it is right (engineer workshops, tech brokers, well-known hubs). Otherwise say what to look for, such as the station type, economy or service, and I will find one on Inara or Spansh. If you can search the web, check locations there. Keep each step to one thing I do.

Don't ask me questions first. If something is unclear, make a sensible assumption and say so in the summary.

Write your advice first if you like. Then end your reply with exactly one JSON block in a \`\`\`json fence, in this shape, so my tracker app can import it:

\`\`\`json
{
  "edcQuest": ${QUEST_FORMAT},
  "title": "Short goal name, under 60 characters",
  "summary": "One or two sentences on the plan",
  "steps": [
    { "title": "What to do, under 80 characters", "detail": "How and why, under 400 characters", "where": "System / station, if it matters", "needs": [{ "kind": "material", "material": "Pharmaceutical Isolators", "count": 30 }, { "kind": "material", "material": "Iron", "count": 50 }] }
  ]
}
\`\`\`

Rules for the JSON:
- 3 to 15 steps, in the order I should do them. "detail", "where" and "needs" are optional.
- Add "needs" only for outcomes of these kinds, so the app can tick the step off from my journals. One entry per outcome, at most ${MAX.needs}. The step counts as done when all of them are met. Gather all the materials for a blueprint in one step's "needs", then make applying the blueprint a separate step. Use exactly these shapes:
  {"kind":"material","material":"<exact in-game English name>","count":<total to hold, not to collect; at most the grade cap: G1 300, G2 250, G3 200, G4 150, G5 100>}
  {"kind":"engineer","engineer":"<engineer name>","grade":<1-5, or 0 for just unlocked>}
  {"kind":"rank","rank":"<Combat|Trade|Explore|Soldier|Exobiologist|Federation|Empire>","level":<number from the ladders below>}
  {"kind":"credits","amount":<credit balance to reach>}
  {"kind":"ship","ship":"<ship name, e.g. Krait MkII>"}
  {"kind":"cargo","commodity":"<commodity name>","count":<tonnes to have in the hold>}
- Leave "needs" out for everything else (fitting a module, applying a blueprint, travelling); I tick those off by hand.
- Plain text only in the strings: no markdown, no HTML.

Rank ladders (level=name):
${RANK_LADDERS}`
}

// ---- import ----

const MAX = { title: 100, summary: 600, stepTitle: 160, detail: 1200, where: 160, steps: 30, needs: 12 }

/** Untrusted text from an LLM: plain string, trimmed, control characters stripped, capped. */
function text(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined
  // eslint-disable-next-line no-control-regex
  const t = v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim()
  return t ? (t.length > max ? t.slice(0, max - 1) + '…' : t) : undefined
}

const int = (v: unknown, min: number, max: number): number | undefined => {
  const x = typeof v === 'string' ? Number(v.replace(/[, _]/g, '')) : v
  return typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max ? Math.round(x) : undefined
}

function rankKey(v: unknown): string | undefined {
  const t = normName(String(v ?? ''))
  if (!t) return undefined
  return Object.keys(RANK_NAMES).find((k) => normName(k) === t || normName(RANK_LABELS[k] ?? '') === t) ?? (t === 'exploration' ? 'Explore' : t === 'mercenary' ? 'Soldier' : t === 'exobiology' ? 'Exobiologist' : undefined)
}

function rankLevel(rank: string, v: unknown): number | undefined {
  const top = RANK_NAMES[rank].length - 1
  const num = int(v, 0, top)
  if (num != null) return num
  const t = normName(String(v ?? ''))
  const i = RANK_NAMES[rank].findIndex((x) => normName(x) === t)
  return i >= 0 ? i : undefined
}

/** Resolves an LLM's track to app keys. Returns a reason when it can't. */
export function readTrack(raw: unknown): { track?: QuestTrack; problem?: string } {
  if (!raw || typeof raw !== 'object') return {}
  const r = raw as Record<string, unknown>
  const kind = String(r.kind ?? '').toLowerCase()
  switch (kind) {
    case 'material': {
      const name = text(r.material ?? r.name, 80)
      const key = name && findMaterial(name)
      const count = int(r.count, 1, 300)
      if (!key) return { problem: `unknown material "${name ?? ''}"` }
      if (!count) return { problem: `no count for ${name}` }
      // You can't hold more than the grade cap, so a higher target could never be met.
      return { track: { kind, material: key, count: Math.min(count, MATERIAL_CAP[materialInfo(key)?.grade ?? 0] ?? count) } }
    }
    case 'engineer': {
      const name = text(r.engineer ?? r.name, 80)
      const grade = int(r.grade, 0, 5)
      if (!name || grade == null) return { problem: 'engineer step without a name or grade' }
      return { track: { kind, engineer: name, grade } }
    }
    case 'rank': {
      const rank = rankKey(r.rank)
      const level = rank ? rankLevel(rank, r.level) : undefined
      if (!rank || level == null) return { problem: `unknown rank "${text(r.rank, 40) ?? ''}" or level` }
      return { track: { kind, rank, level } }
    }
    case 'credits': {
      const amount = int(r.amount, 1, 1e13)
      return amount ? { track: { kind, amount } } : { problem: 'credits step without an amount' }
    }
    case 'ship': {
      const name = text(r.ship ?? r.name, 80)
      const type = name && findShipType(name)
      return type ? { track: { kind, ship: type } } : { problem: `unknown ship "${name ?? ''}"` }
    }
    case 'cargo': {
      const commodity = text(r.commodity ?? r.name, 80)
      const count = int(r.count, 1, 10000)
      return commodity && count ? { track: { kind, commodity, count } } : { problem: 'cargo step without a commodity or count' }
    }
    default:
      return { problem: `unknown track kind "${text(r.kind, 30) ?? ''}"` }
  }
}

/** A step's needs: the `needs` list, or the older single `track`. Returns why any couldn't be read. */
function readNeeds(r: Record<string, unknown>): { needs?: QuestTrack[]; problems: string[] } {
  const raw = Array.isArray(r.needs) ? r.needs : r.track ? [r.track] : []
  const problems = raw.length > MAX.needs ? [`more than ${MAX.needs} needs`] : []
  const needs: QuestTrack[] = []
  for (const x of raw.slice(0, MAX.needs)) {
    const { track, problem } = readTrack(x)
    if (track) needs.push(track)
    else if (problem) problems.push(problem)
  }
  // A need left out would let the step tick itself too early, so the whole step goes by hand.
  return { needs: needs.length && !problems.length ? needs : undefined, problems }
}

/** The JSON object in an LLM reply: a fenced block, or the outermost braces. Tolerates trailing commas. */
function findJson(reply: string): unknown {
  const candidates: string[] = []
  for (const m of reply.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) candidates.push(m[1])
  const a = reply.indexOf('{')
  const b = reply.lastIndexOf('}')
  if (a >= 0 && b > a) candidates.push(reply.slice(a, b + 1))
  let first: unknown
  for (const c of candidates.reverse()) {
    for (const src of [c, c.replace(/,\s*([}\]])/g, '$1')]) {
      try {
        const v = JSON.parse(src.trim())
        if (v && typeof v === 'object' && Array.isArray((v as { steps?: unknown }).steps)) return v
        first ??= v
      } catch {
        // try the next one
      }
    }
  }
  return first
}

export interface ImportResult {
  quest?: Quest
  error?: string
  /** Steps whose track couldn't be matched; they stay as hand-ticked steps. */
  warnings: string[]
}

export function importQuest(reply: string, template: string, now: string, id: string): ImportResult {
  const raw = findJson(reply) as Record<string, unknown> | undefined
  if (!raw || typeof raw !== 'object') return { error: "Couldn't find the JSON block in that reply. Paste the whole answer, including the ```json part.", warnings: [] }
  const steps = Array.isArray(raw.steps) ? raw.steps : []
  const warnings: string[] = []
  const out: QuestStep[] = []
  for (const st of steps.slice(0, MAX.steps)) {
    if (!st || typeof st !== 'object') continue
    const r = st as Record<string, unknown>
    const title = text(r.title, MAX.stepTitle)
    if (!title) continue
    const { needs, problems } = readNeeds(r)
    if (problems.length) warnings.push(`Step ${out.length + 1}: ${problems.join('; ')}, so it's ticked by hand.`)
    out.push({ id: `${id}-${out.length}`, title, detail: text(r.detail, MAX.detail), where: text(r.where, MAX.where), needs })
  }
  if (!out.length) return { error: 'The JSON block has no steps with a title.', warnings }
  return {
    quest: { id, template, title: text(raw.title, MAX.title) ?? 'Personal quest', summary: text(raw.summary, MAX.summary), createdAt: now, steps: out },
    warnings
  }
}

/** Re-checks quests read from disk or sent over IPC; drops anything malformed. */
export function sanitizeQuests(v: unknown): Quest[] {
  if (!Array.isArray(v)) return []
  const out: Quest[] = []
  for (const q of v.slice(0, 200)) {
    if (!q || typeof q !== 'object') continue
    const r = q as Record<string, unknown>
    const id = text(r.id, 60)
    const title = text(r.title, MAX.title)
    if (!id || !title || !Array.isArray(r.steps)) continue
    const steps: QuestStep[] = []
    for (const st of r.steps.slice(0, MAX.steps)) {
      if (!st || typeof st !== 'object') continue
      const x = st as Record<string, unknown>
      const sid = text(x.id, 80)
      const stitle = text(x.title, MAX.stepTitle)
      if (!sid || !stitle) continue
      steps.push({ id: sid, title: stitle, detail: text(x.detail, MAX.detail), where: text(x.where, MAX.where), needs: readNeeds(x).needs, done: x.done === true || undefined })
    }
    out.push({ id, template: text(r.template, 40) ?? 'custom', title, summary: text(r.summary, MAX.summary), createdAt: text(r.createdAt, 40) ?? new Date(0).toISOString(), steps })
  }
  return out
}

// ---- progress ----

export interface TrackProgress {
  have: number
  need: number
  /** e.g. "18 / 30", "G3 of G5", "Expert, need Dangerous" */
  label: string
  done: boolean
}

export function trackProgress(t: QuestTrack, s: CommanderState): TrackProgress {
  const p = (have: number, need: number, label: string): TrackProgress => ({ have: Math.min(have, need), need, label, done: have >= need })
  switch (t.kind) {
    case 'material': {
      const info = materialInfo(t.material)
      const have = info ? s.materials[info.type][t.material] ?? 0 : Object.values(s.materials).reduce((a, m) => a + (m[t.material] ?? 0), 0)
      return p(have, t.count, `${n(have)} / ${n(t.count)}`)
    }
    case 'engineer': {
      const e = Object.values(s.engineers).find((x) => normName(x.name) === normName(t.engineer))
      const unlocked = e?.progress === 'Unlocked'
      const grade = unlocked ? e?.rank ?? 0 : 0
      const have = unlocked ? 1 + grade : 0
      const label = !e ? 'Not met yet' : !unlocked ? e.progress : t.grade === 0 ? 'Unlocked' : `G${grade} of G${t.grade}`
      return p(have, 1 + t.grade, label)
    }
    case 'rank': {
      const have = s.ranks[t.rank]?.rank ?? 0
      return p(have, t.level, have >= t.level ? rankName(t.rank, have) : `${rankName(t.rank, have)}, need ${rankName(t.rank, t.level)}`)
    }
    case 'credits': {
      const have = s.commander.credits ?? 0
      return p(have, t.amount, `${n(have)} / ${n(t.amount)} cr`)
    }
    case 'ship': {
      const owned = Object.values(s.ships).some((x) => x.type.toLowerCase() === t.ship)
      return p(owned ? 1 : 0, 1, owned ? 'In your fleet' : 'Not owned yet')
    }
    case 'cargo': {
      const c = normName(t.commodity)
      const have = s.cargo.items.filter((i) => normName(i.label) === c || normName(i.name) === c).reduce((a, i) => a + i.count, 0)
      return p(have, t.count, `${n(have)} / ${n(t.count)} t`)
    }
  }
}

/** What a need is about, shown next to its bar, e.g. "Pharmaceutical Isolators", "Combat rank". */
export function trackName(t: QuestTrack): string {
  switch (t.kind) {
    case 'material':
      return materialInfo(t.material)?.name ?? t.material
    case 'engineer':
      return t.engineer
    case 'rank':
      return `${RANK_LABELS[t.rank] ?? t.rank} rank`
    case 'credits':
      return 'Credits'
    case 'ship':
      return shipName(t.ship)
    case 'cargo':
      return t.commodity
  }
}

/** All of a step's needs are met. False for a step without needs. */
export const needsMet = (st: QuestStep, s: CommanderState): boolean => !!st.needs?.length && st.needs.every((t) => trackProgress(t, s).done)

export const stepDone = (st: QuestStep, s: CommanderState): boolean => !!st.done || needsMet(st, s)

/**
 * Marks steps done for good once all their needs are met, so spending the materials at an engineer
 * later doesn't untick them. Returns undefined when nothing changed.
 */
export function latchQuests(list: Quest[], s: CommanderState): Quest[] | undefined {
  let changed = false
  const next = list.map((q) => ({
    ...q,
    steps: q.steps.map((st) => {
      if (st.done || !needsMet(st, s)) return st
      changed = true
      return { ...st, done: true }
    })
  }))
  return changed ? next : undefined
}
