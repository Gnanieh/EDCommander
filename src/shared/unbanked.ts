import type { Unbanked } from './types'

export interface UnbankedTotals {
  bounties: number
  bonds: number
  /** Systems and bodies of unsold cartographic data. */
  systems: number
  bodies: number
  firstDiscoveries: number
  /** Your average payout per system over past sales; undefined until you've sold some. */
  perSystem?: number
  /** systems × perSystem, or undefined with no sales to go on. */
  exploration?: number
  samples: number
  /** Value of the samples whose species you've sold before. */
  organic: number
  /** Samples of species you've never sold, so their price isn't known. */
  organicUnpriced: number
  /** Everything with a known or estimated value. */
  total: number
}

const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0)

export function unbankedTotals(u: Unbanked): UnbankedTotals {
  const sys = Object.values(u.exploration)
  const perSystem = u.explorationSold.systems > 0 ? u.explorationSold.credits / u.explorationSold.systems : undefined
  const exploration = perSystem != null && sys.length ? Math.round(sys.length * perSystem) : undefined
  let organic = 0
  let organicUnpriced = 0
  for (const x of u.organic) {
    const p = u.organicPrices[x.species]
    if (p != null) organic += p
    else organicUnpriced++
  }
  const bounties = sum(u.bounties)
  const bonds = sum(u.bonds)
  return {
    bounties,
    bonds,
    systems: sys.length,
    bodies: sys.reduce((a, x) => a + x.bodies.length, 0),
    firstDiscoveries: sys.reduce((a, x) => a + x.firstDiscoveries, 0),
    perSystem,
    exploration,
    samples: u.organic.length,
    organic,
    organicUnpriced,
    total: bounties + bonds + (exploration ?? 0) + organic
  }
}
