// Colonisation builds: what each construction site still needs, against your hold and your ship's cargo capacity.
// The build data comes from `ColonisationConstructionDepot` / `ColonisationContribution` (see the reducer).
import type { Build, CommanderState } from './types'

export interface GoodNeed {
  name: string
  label: string
  required: number
  provided: number
  /** Tonnes still to deliver. */
  left: number
  /** Tonnes of it in your hold now (mission cargo not counted). */
  inHold: number
  /** Tonnes of it you delivered yourself. */
  mine: number
}

export interface BuildNeeds {
  /** Most left first; delivered goods last. */
  goods: GoodNeed[]
  required: number
  left: number
  /** Tonnes in your hold that the build needs, at most what is left of each good. */
  inHold: number
  /** Cargo capacity of the ship you fly now; undefined when the journals don't give it. */
  cap?: number
  /** Full loads to deliver what is left, counting the load in your hold as one of them. Undefined without a capacity. */
  trips?: number
}

export function buildNeeds(b: Build, s: CommanderState): BuildNeeds {
  const hold = (name: string) => s.cargo.items.filter((i) => i.name === name && !i.mission).reduce((a, i) => a + i.count, 0)
  const goods = b.goods
    .map((g) => ({ name: g.name, label: g.label, required: g.required, provided: g.provided, left: Math.max(0, g.required - g.provided), inHold: hold(g.name), mine: b.contributed[g.name] ?? 0 }))
    .sort((a, c) => c.left - a.left || a.label.localeCompare(c.label))
  const left = goods.reduce((a, g) => a + g.left, 0)
  const cap = s.currentShipId != null ? s.ships[String(s.currentShipId)]?.cargoCap : undefined
  return {
    goods,
    required: goods.reduce((a, g) => a + g.required, 0),
    left,
    inHold: goods.reduce((a, g) => a + Math.min(g.inHold, g.left), 0),
    cap: cap || undefined,
    trips: cap ? Math.ceil(left / cap) : undefined
  }
}

/** The site's name from your dock there, or its MarketID when the app never saw you dock. */
export const buildName = (b: Build, s: CommanderState): string => s.stations[String(b.marketId)]?.name ?? `Construction site ${b.marketId}`

/** Builds still under way, the one you worked on last first. */
export const activeBuilds = (s: CommanderState): Build[] =>
  Object.values(s.builds)
    .filter((b) => !b.complete && !b.failed)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
