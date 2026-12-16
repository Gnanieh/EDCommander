// Material trader rates, pinned engineering blueprints and what each engineer offers. Pure: no fs or Electron.
import blueprintsData from './data/blueprints.json'
import experimentalsData from './data/experimentals.json'
import engineersData from './data/engineers.json'
import moduleTypesData from './data/moduletypes.json'
import { MATERIALS } from './names'
import type { CommanderState, ShipModule } from './types'

/** Materials per roll, by material symbol. */
export type Cost = Record<string, number>
/**
 * A blueprint keyed by the journal's BlueprintName. grades: "1".."5", only the ones it has.
 * coins: Merc Coin per roll, by grade, for the recipes that charge it. x: experimentals it accepts.
 */
export interface Blueprint { name: string; module: string; grades: Record<string, Cost>; coins?: Record<string, number>; x?: string[] }

export const BLUEPRINTS = blueprintsData as Record<string, Blueprint>
export const EXPERIMENTALS = experimentalsData as Record<string, { name: string; cost: Cost }>

export const gradesOf = (bp: string): number[] => Object.keys(BLUEPRINTS[bp]?.grades ?? {}).map(Number).sort((a, b) => a - b)

export const heldOf = (s: CommanderState, sym: string): number => {
  const type = MATERIALS[sym]?.type
  return type ? (s.materials[type]?.[sym] ?? 0) : 0
}

// ---- material trader ----

// Trade rates from memory, NOT checked at an in-game trader. Change them here only.
// Same category: one grade up costs 6 of the grade below; one grade down gives 3.
// Other category of the same type: 6 times the cost (same grade 6:1, one grade down 2:1).
// Raw, manufactured and encoded never trade with each other; materials without a category don't trade.
const UP = 6
const DOWN = 3
const CROSS = 6

export interface TradeRate { give: number; get: number }

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)

/** Units of `from` the trader takes for `get` units of `to`, or null if it won't trade them. */
export function tradeRate(from: string, to: string): TradeRate | null {
  const a = MATERIALS[from]
  const b = MATERIALS[to]
  if (!a || !b || from === to || !a.category || !b.category || a.type !== b.type) return null
  const d = b.grade - a.grade
  const give = (d > 0 ? UP ** d : 1) * (a.category === b.category ? 1 : CROSS)
  const get = d < 0 ? DOWN ** -d : 1
  const g = gcd(give, get)
  return { give: give / g, get: get / g }
}

export interface TradeOption extends TradeRate {
  from: string
  /** What you hold of `from`, less what `keep` reserves. */
  spare: number
  /** How many of the target the spare units buy. */
  can: number
  /** Units of `from` to give for `need` of the target, in whole trades. */
  cost: number
}

/**
 * Held materials that trade into `target`, best first: sources that cover `need` before those
 * that don't, then the one that spends the smallest share of its spare units.
 * `keep` reserves units you need for something else (your pins), so they aren't offered.
 */
export function tradeOptions(s: CommanderState, target: string, need: number, keep: Cost = {}): TradeOption[] {
  const type = MATERIALS[target]?.type
  if (!type) return []
  const out: TradeOption[] = []
  for (const [from, held] of Object.entries(s.materials[type] ?? {})) {
    const rate = tradeRate(from, target)
    if (!rate) continue
    const spare = held - (keep[from] ?? 0)
    const can = Math.floor(spare / rate.give) * rate.get
    if (can > 0) out.push({ from, ...rate, spare, can, cost: Math.ceil(need / rate.get) * rate.give })
  }
  const covers = (o: TradeOption) => Number(o.can >= need)
  return out.sort((a, b) => covers(b) - covers(a) || a.cost / a.spare - b.cost / b.spare)
}

// ---- pinned blueprints ----

/** A blueprint you plan to roll. ship + slot: an optional fitted module it's for. */
export interface Pin {
  id: string
  blueprint: string
  grade: number
  ship?: number
  slot?: string
  experimental?: string
}

export interface PinPlan {
  module?: ShipModule
  /** Grade and quality it starts from: the fitted module's when it has the same blueprint, else 0. */
  level: number
  quality: number
  /** Rolls still to do, per grade, lowest first. */
  steps: { grade: number; rolls: number }[]
  /** The experimental still to apply, if any. */
  experimental?: string
}

/**
 * Rolls are an estimate: grade N takes N rolls at full engineer reputation.
 * A fitted module with the same blueprint keeps its grade, and the rolls left at that grade
 * are round((1 - quality) * grade).
 */
export function pinPlan(pin: Pin, s: CommanderState): PinPlan | undefined {
  const bp = BLUEPRINTS[pin.blueprint]
  if (!bp) return undefined
  const module = pin.ship != null && pin.slot ? s.ships[String(pin.ship)]?.modules.find((m) => m.slot === pin.slot) : undefined
  // Journal values are untrusted: a module's BlueprintName may be missing.
  const eng = module?.eng?.blueprint?.toLowerCase() === pin.blueprint.toLowerCase() ? module.eng : undefined
  const level = eng?.level ?? 0
  const quality = eng?.quality ?? 0
  const steps: PinPlan['steps'] = []
  for (const grade of gradesOf(pin.blueprint)) {
    if (grade > pin.grade || grade < level) continue
    const rolls = grade === level ? Math.round((1 - quality) * grade) : grade
    if (rolls > 0) steps.push({ grade, rolls })
  }
  const x = pin.experimental ? EXPERIMENTALS[pin.experimental] : undefined
  const fitted = module?.eng?.experimental?.toLowerCase()
  const experimental = x && fitted !== x.name.toLowerCase() && fitted !== pin.experimental ? pin.experimental : undefined
  return { module, level, quality, steps, experimental }
}

export interface MaterialNeed {
  sym: string
  /** For each pin's next step: the grade it's on, or its experimental once the grades are done. */
  next: number
  /** For every pin all the way to its target grade and experimental. */
  target: number
  held: number
  missing: number
}

const addCost = (to: Cost, cost: Cost, times: number) => {
  for (const [k, n] of Object.entries(cost)) to[k] = (to[k] ?? 0) + n * times
}

/** Materials all pins need, summed, with what you hold. Short materials first. */
export function pinNeeds(pins: Pin[], s: CommanderState): MaterialNeed[] {
  const next: Cost = {}
  const target: Cost = {}
  for (const pin of pins) {
    const plan = pinPlan(pin, s)
    if (!plan) continue
    const grades = BLUEPRINTS[pin.blueprint].grades
    plan.steps.forEach((st, i) => {
      addCost(target, grades[st.grade], st.rolls)
      if (i === 0) addCost(next, grades[st.grade], st.rolls)
    })
    if (plan.experimental) {
      const cost = EXPERIMENTALS[plan.experimental].cost
      addCost(target, cost, 1)
      if (!plan.steps.length) addCost(next, cost, 1)
    }
  }
  return Object.keys(target)
    .map((sym) => {
      const held = heldOf(s, sym)
      return { sym, next: next[sym] ?? 0, target: target[sym], held, missing: Math.max(0, target[sym] - held) }
    })
    .sort((a, b) => Number(b.missing > 0) - Number(a.missing > 0) || (MATERIALS[a.sym]?.name ?? a.sym).localeCompare(MATERIALS[b.sym]?.name ?? b.sym))
}

/** Merc Coin all pins need, for each pin's next grade and to its target, from the same rolls as pinNeeds. */
export function pinCoins(pins: Pin[], s: CommanderState): { next: number; target: number } {
  let next = 0
  let target = 0
  for (const pin of pins) {
    const coins = BLUEPRINTS[pin.blueprint]?.coins
    const plan = coins ? pinPlan(pin, s) : undefined
    plan?.steps.forEach((st, i) => {
      const n = (coins?.[st.grade] ?? 0) * st.rolls
      target += n
      if (i === 0) next += n
    })
  }
  return { next, target }
}

/** Re-checks pins read from disk or sent over IPC; drops anything malformed or unknown. */
export function sanitizePins(v: unknown): Pin[] {
  if (!Array.isArray(v)) return []
  const out: Pin[] = []
  for (const p of v.slice(0, 50)) {
    if (!p || typeof p !== 'object') continue
    const r = p as Record<string, unknown>
    const id = typeof r.id === 'string' ? r.id.slice(0, 60) : ''
    const bp = typeof r.blueprint === 'string' && Object.hasOwn(BLUEPRINTS, r.blueprint) ? r.blueprint : ''
    const grades = gradesOf(bp)
    if (!id || !grades.length || typeof r.grade !== 'number' || !grades.includes(r.grade)) continue
    const ship = typeof r.ship === 'number' && Number.isSafeInteger(r.ship) ? r.ship : undefined
    const slot = ship != null && typeof r.slot === 'string' && /^\w{1,40}$/.test(r.slot) ? r.slot : undefined
    const x = typeof r.experimental === 'string' && BLUEPRINTS[bp].x?.includes(r.experimental) ? r.experimental : undefined
    out.push({ id, blueprint: bp, grade: r.grade, ship: slot ? ship : undefined, slot, experimental: x })
  }
  return out
}

// ---- engineer planner ----

/** A coriolis module type ("fsd", "mc"): its name and the experimentals it accepts. */
export const MODULE_TYPES = moduleTypesData as Record<string, { name: string; x?: string[] }>
/** Ship engineers from coriolis-data: module type → blueprint → highest grade they offer. */
const ENGINEERS = engineersData as Record<string, Record<string, Record<string, number>>>
export const SHIP_ENGINEERS = Object.keys(ENGINEERS).sort((a, b) => a.localeCompare(b))

const nameKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '')
const BY_KEY = new Map(SHIP_ENGINEERS.map((n) => [nameKey(n), n]))

/** The data's name for an engineer the journal names, or undefined for an on-foot engineer. Case and quotes don't count. */
export const shipEngineer = (name: string): string | undefined => BY_KEY.get(nameKey(name))

export interface ModuleOffer { type: string; name: string; top: number }

/** Module types an engineer works on, with the highest grade they offer on each, by name. */
export function engineerOffers(engineer: string): ModuleOffer[] {
  const types = ENGINEERS[shipEngineer(engineer) ?? '']
  if (!types) return []
  return Object.entries(types)
    .map(([type, bps]) => ({ type, name: MODULE_TYPES[type].name, top: Math.max(...Object.values(bps)) }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** An engineer's blueprints for one module type, each with its highest grade, and the experimentals of that type. */
export function moduleOffer(engineer: string, type: string): { blueprints: { blueprint: string; top: number }[]; x: string[] } {
  const bps = ENGINEERS[shipEngineer(engineer) ?? '']?.[type]
  if (!bps) return { blueprints: [], x: [] }
  const blueprints = Object.entries(bps)
    .map(([blueprint, top]) => ({ blueprint, top }))
    .sort((a, b) => BLUEPRINTS[a.blueprint].name.localeCompare(BLUEPRINTS[b.blueprint].name))
  return { blueprints, x: MODULE_TYPES[type].x ?? [] }
}

const sameExperimental = (a: string, b: string): boolean => {
  const x = EXPERIMENTALS[a]
  const y = EXPERIMENTALS[b]
  if (!x || !y || x.name !== y.name) return false
  const keys = Object.keys(x.cost)
  return keys.length === Object.keys(y.cost).length && keys.every((k) => x.cost[k] === y.cost[k])
}

/**
 * The id a blueprint accepts for an experimental, so a pin keeps it (sanitizePins). coriolis has two
 * ids for Plasma Slug (rail gun, plasma accelerator) with one recipe, and a blueprint keeps one of them.
 * Same name alone isn't enough: Double Braced on weapons and on an FSD cost different materials.
 */
export const acceptedExperimental = (blueprint: string, id: string): string | undefined =>
  BLUEPRINTS[blueprint]?.x?.find((o) => o === id || sameExperimental(o, id))
