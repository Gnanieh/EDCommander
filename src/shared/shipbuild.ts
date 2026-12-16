// The ship planner's one link to Almanac-Core (@elite-dangerous-almanac/core, pinned in package.json).
// Views use these helpers, never Almanac's types directly, so an Almanac upgrade changes only this file.
import {
  BuildMetrics, SHIPS, ShipLoadout,
  type ArmourMetrics, type LoadoutEvent, type LoadoutSlot, type MobilityMetrics, type OutfittingModule, type PowerBudget, type ShieldMetrics
} from '@elite-dangerous-almanac/core/ships'
import type { CommanderState, Ship } from './types'
import type { SavedLoadout } from './builds'
import { RANK_NAMES } from './ranks'
import { moduleName, shipName, slotInfo, type SlotGroup } from './names'

export type Build = ShipLoadout
export type { LoadoutSlot, OutfittingModule }

/** Every hull the planner knows, by the journal's ship symbol, sorted by name. */
export const HULLS: { type: string; name: string }[] = SHIPS
  .map((sh) => ({ type: sh.symbol.toLowerCase(), name: shipName(sh.symbol) }))
  .sort((a, b) => a.name.localeCompare(b.name))

/** Hulls that need a navy rank to buy, from coriolis-data's ship `requirements` (checked 16 Dec 2026). */
const RANK_NEEDED: Record<string, ['Federation' | 'Empire', number]> = {
  federation_dropship: ['Federation', 3],
  federation_dropship_mkii: ['Federation', 5],
  federation_gunship: ['Federation', 7],
  federation_corvette: ['Federation', 12],
  empire_courier: ['Empire', 3],
  empire_trader: ['Empire', 7],
  cutter: ['Empire', 12]
}

/** What stops you buying this hull, or undefined when nothing does. */
export function rankLock(type: string, s: CommanderState): string | undefined {
  const need = RANK_NEEDED[type.toLowerCase()]
  if (!need) return undefined
  const [track, rank] = need
  const have = s.ranks[track]?.rank ?? 0
  if (have >= rank) return undefined
  const navy = `${track === 'Federation' ? 'Federal' : 'Imperial'} Navy`
  return `Needs ${navy} rank ${RANK_NAMES[track][rank]} (${have ? `you're ${RANK_NAMES[track][have]}` : `you have no ${navy} rank`})`
}

// ---- building ----

/** A fleet ship's last Loadout, rebuilt from the journal state. */
export function loadoutOf(sh: Ship): LoadoutEvent {
  return {
    event: 'Loadout',
    Ship: sh.type,
    ShipName: sh.name,
    ShipIdent: sh.ident,
    Modules: sh.modules.map((m) => ({
      Slot: m.slot,
      Item: m.item,
      On: m.on,
      Priority: m.priority,
      Health: m.health,
      Value: m.value,
      Engineering: m.eng ? {
        BlueprintName: m.eng.blueprint,
        Level: m.eng.level,
        Quality: m.eng.quality,
        ExperimentalEffect: m.eng.experimentalSymbol,
        Modifiers: m.eng.modifiers.map((x) => ({ Label: x.label, Value: x.value, OriginalValue: x.original, LessIsGood: x.lessIsGood ? 1 : 0 }))
      } : undefined
    }))
  }
}

/** A fleet ship as a build; undefined until the journal has shown its loadout. */
export function fromShip(sh: Ship): Build | undefined {
  if (!sh.modules.length) return undefined
  try {
    return ShipLoadout.fromLoadout(loadoutOf(sh))
  } catch {
    return undefined
  }
}

/** A hull with the modules it comes with in the shipyard. */
export function stock(type: string): Build | undefined {
  try {
    return ShipLoadout.default(type)
  } catch {
    return undefined
  }
}

export function fromSaved(l: SavedLoadout): Build | undefined {
  try {
    return ShipLoadout.fromLoadout(l)
  } catch {
    return undefined
  }
}

export function toSaved(b: Build): SavedLoadout {
  const e = b.toLoadoutEvent()
  return {
    Ship: e.Ship,
    Modules: e.Modules.map((m) => ({
      Slot: m.Slot,
      Item: m.Item,
      On: m.On,
      Priority: m.Priority,
      Engineering: m.Engineering ? {
        BlueprintName: m.Engineering.BlueprintName,
        Level: m.Engineering.Level,
        Quality: m.Engineering.Quality,
        ExperimentalEffect: m.Engineering.ExperimentalEffect,
        Modifiers: m.Engineering.Modifiers?.flatMap((x) => x.Value != null ? [{ Label: x.Label, Value: x.Value, OriginalValue: x.OriginalValue, LessIsGood: x.LessIsGood }] : [])
      } : undefined
    }))
  }
}

/** A changed copy: builds are mutable in Almanac, but React state must not be. Throws Almanac's LoadoutEditError. */
export function edit(b: Build, change: (copy: Build) => void): Build {
  const copy = ShipLoadout.fromLoadout(b.toLoadoutEvent())
  change(copy)
  return copy
}

// ---- slots and modules ----

export const GROUPS: SlotGroup[] = ['Hardpoints', 'Utility', 'Core', 'Optional', 'Military']

/** The slot's group in the planner; undefined for slots it hides (the cargo hatch). */
export function groupOf(slot: LoadoutSlot): SlotGroup | undefined {
  if (slot.kind === 'hardpoint') return 'Hardpoints'
  if (slot.kind === 'utility') return 'Utility'
  if (slot.kind === 'core' || slot.kind === 'armour') return 'Core'
  if (slot.kind === 'optional') return slot.restriction === 'military' ? 'Military' : 'Optional'
  return undefined
}

export function slotLabel(slot: LoadoutSlot): string {
  const info = slotInfo(slot.key)
  return info.group === 'Other' ? slot.name : info.label
}

/** The name the rest of the app gives a module ("5A Frame Shift Drive", "Pulse Laser (fixed, small)"). */
export const moduleLabel = (symbol: string): string => moduleName(symbol)

export interface Option {
  module: OutfittingModule
  label: string
  /** List price, in credits. */
  cost: number
  /** Change to unladen mass, in tonnes. */
  mass: number
  /** Change to spare power, in MW: negative uses power. */
  power: number
  /** Change to the longest jump, in light years. */
  jump: number
  current: boolean
}

export interface Family {
  id: string
  name: string
  options: Option[]
}

/** Everything that fits the slot, by module family, each with what fitting it would change. */
export function optionsFor(b: Build, slotKey: string): Family[] {
  const before = BuildMetrics.of(b)
  const base = { mass: b.unladenMass, power: before.powerBudget().headroom, jump: before.maxJumpRange() }
  const now = b.fittedModuleAt(slotKey)?.symbol.toLowerCase()
  const event = b.toLoadoutEvent()
  const families = new Map<string, Family>()
  for (const module of b.modulesForSlot(slotKey)) {
    let after: { mass: number; power: number; jump: number }
    try {
      const c = ShipLoadout.fromLoadout(event).setModule(slotKey, module)
      const m = BuildMetrics.of(c)
      after = { mass: c.unladenMass, power: m.powerBudget().headroom, jump: m.maxJumpRange() }
    } catch {
      continue
    }
    const f = families.get(module.familyId) ?? { id: module.familyId, name: module.name, options: [] }
    families.set(module.familyId, f)
    f.options.push({
      module,
      label: moduleLabel(module.symbol),
      cost: module.cost ?? 0,
      mass: after.mass - base.mass,
      power: after.power - base.power,
      jump: after.jump - base.jump,
      current: module.symbol.toLowerCase() === now
    })
  }
  // Biggest first, then best rating, as in the game's outfitting list.
  for (const f of families.values()) f.options.sort((x, y) => y.module.class - x.module.class || x.module.rating.localeCompare(y.module.rating) || x.label.localeCompare(y.label))
  return [...families.values()].sort((a, b2) => a.name.localeCompare(b2.name))
}

/** Where you already have each module, by lowercase symbol: "In storage at Shinrarta Dezhra" or "On Endeavour". */
export function ownedModules(s: CommanderState, except?: number): Map<string, string> {
  const out = new Map<string, string>()
  for (const m of s.storedModules) out.set(m.item.toLowerCase(), m.system ? `In storage at ${m.system}` : 'In storage')
  for (const sh of Object.values(s.ships)) {
    if (sh.id === except) continue
    for (const m of sh.modules) if (!out.has(m.item)) out.set(m.item, `On ${sh.name || shipName(sh.type)}`)
  }
  return out
}

// ---- figures ----

export interface Figures {
  /** List prices, in credits. */
  hull: number
  modules: number
  total: number
  rebuy: number
  mass: { hull: number; unladen: number; laden: number }
  jump: { max: number; unladen: number; laden: number; range: number }
  fuel: number
  cargo: number
  passengers: number
  power: PowerBudget
  shields: ShieldMetrics | null
  armour: ArmourMetrics
  speed: MobilityMetrics | null
  ladenSpeed: MobilityMetrics | null
  engines: { capacity: number; recharge: number } | null
  problems: string[]
}

export function figures(b: Build): Figures {
  const m = BuildMetrics.of(b)
  const cost = m.buildCost().credits
  const mass = m.buildMass()
  const jumps = m.jumpRangeSummary()
  const cargo = b.cargoCapacity
  const shields = m.shieldMetricsResult()
  const speed = m.mobilityMetricsResult()
  const laden = m.mobilityMetricsResult({ cargo })
  const dist = m.distributorMetricsResult()
  return {
    hull: cost.hull,
    modules: cost.modules,
    total: cost.total,
    rebuy: cost.rebuy,
    mass: { hull: mass.hull, unladen: b.unladenMass, laden: m.buildMass({ cargo }).total },
    jump: { max: jumps.max, unladen: jumps.unladen, laden: jumps.laden, range: jumps.totalUnladen.range },
    fuel: b.fuelCapacity.main,
    cargo,
    passengers: b.passengerCapacity,
    power: m.powerBudget(),
    shields: shields.value,
    armour: m.armourMetrics(),
    speed: speed.value,
    ladenSpeed: laden.value,
    engines: dist.value ? { capacity: dist.value.engines.capacity, recharge: dist.value.engines.rechargeRate } : null,
    problems: b.validation().issues.map((i) => i.message)
  }
}

/** What the build costs you on top of what you own: the source ship's modules and your stored ones are free. */
export function toSpend(b: Build, from: Ship | undefined, s: CommanderState): number {
  const pool = new Map<string, number>()
  const add = (sym: string) => pool.set(sym.toLowerCase(), (pool.get(sym.toLowerCase()) ?? 0) + 1)
  for (const m of from?.modules ?? []) add(m.item)
  for (const m of s.storedModules) add(m.item)
  let total = from && from.type.toLowerCase() === b.shipSymbol.toLowerCase() ? 0 : BuildMetrics.of(b).buildCost().credits.hull
  for (const f of b.fittedModules()) {
    const sym = f.symbol.toLowerCase()
    const left = pool.get(sym) ?? 0
    if (left > 0) pool.set(sym, left - 1)
    else total += f.stats?.cost ?? 0
  }
  return total
}

export interface SlotChange {
  slot: string
  was?: string
  now?: string
}

/** The slots whose module differs between two builds of one hull. */
export function slotChanges(was: Build, now: Build): SlotChange[] {
  const out: SlotChange[] = []
  for (const slot of now.slots()) {
    if (!groupOf(slot)) continue
    const a = was.fittedModuleAt(slot.key)?.symbol.toLowerCase()
    const b = slot.module?.symbol.toLowerCase()
    if (a !== b) out.push({ slot: slotLabel(slot), was: a && moduleLabel(a), now: b && moduleLabel(b) })
  }
  return out
}
