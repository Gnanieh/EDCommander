import { describe, expect, it } from 'vitest'
import { applyCargoFile, applyEvent, createState, type JEvent } from '../src/main/journal/reducer'
import { activeBuilds, buildName, buildNeeds } from '../src/shared/colony'

const ev = (event: string, rest: Record<string, unknown> = {}, timestamp = '2026-12-01T10:00:00Z'): JEvent => ({ timestamp, event, ...rest })

// Fixture shapes from jixxed/ed-journal-schemas; not checked against real journals.
function withBuild() {
  const s = createState()
  applyEvent(s, ev('Loadout', { ShipID: 7, Ship: 'type9', CargoCapacity: 700, Modules: [] }))
  applyEvent(s, ev('Docked', { StarSystem: 'HIP 20485', StationName: 'Kuo Base', MarketID: 1 }))
  applyEvent(s, ev('ColonisationConstructionDepot', {
    MarketID: 1,
    ConstructionProgress: 0.2,
    ConstructionComplete: false,
    ConstructionFailed: false,
    ResourcesRequired: [
      { Name: '$steel_name;', Name_Localised: 'Steel', RequiredAmount: 2000, ProvidedAmount: 500, Payment: 5000 },
      { Name: '$aluminium_name;', Name_Localised: 'Aluminium', RequiredAmount: 600, ProvidedAmount: 0, Payment: 3200 },
      { Name: '$cmmcomposite_name;', Name_Localised: 'CMM Composite', RequiredAmount: 100, ProvidedAmount: 100, Payment: 6800 }
    ]
  }))
  return s
}

describe('colonisation builds', () => {
  it('counts goods left, your hold and the trips left', () => {
    const s = withBuild()
    applyCargoFile(s, { timestamp: 'x', event: 'Cargo', Vessel: 'Ship', Count: 410, Inventory: [{ Name: 'steel', Count: 400 }, { Name: 'aluminium', Count: 10, MissionID: 9 }] })
    const n = buildNeeds(s.builds['1'], s)
    expect(n.goods.map((g) => [g.label, g.left, g.inHold])).toEqual([['Steel', 1500, 400], ['Aluminium', 600, 0], ['CMM Composite', 0, 0]])
    expect(n).toMatchObject({ required: 2700, left: 2100, inHold: 400, cap: 700, trips: 3 })
    expect(buildName(s.builds['1'], s)).toBe('Kuo Base')
  })

  it('caps the useful hold at what is left and counts your own deliveries', () => {
    const s = withBuild()
    applyEvent(s, ev('ColonisationContribution', { MarketID: 1, Contributions: [{ Name: '$Aluminium_name;', Amount: 550 }] }))
    applyCargoFile(s, { timestamp: 'x', event: 'Cargo', Vessel: 'Ship', Count: 100, Inventory: [{ Name: 'aluminium', Count: 100 }] })
    const n = buildNeeds(s.builds['1'], s)
    const al = n.goods.find((g) => g.name === 'aluminium')
    expect(al).toMatchObject({ left: 50, inHold: 100, mine: 550 })
    expect(n.inHold).toBe(50)
  })

  it('gives no trip count without a cargo capacity', () => {
    const s = withBuild()
    s.ships['7'].cargoCap = 0
    expect(buildNeeds(s.builds['1'], s)).toMatchObject({ cap: undefined, trips: undefined })
    // A site you never docked at is named by its MarketID.
    applyEvent(s, ev('ColonisationContribution', { MarketID: 2, Contributions: [{ Name: '$steel_name;', Amount: 5 }] }))
    expect(buildName(s.builds['2'], s)).toBe('Construction site 2')
  })

  it('lists builds under way, newest first', () => {
    const s = withBuild()
    applyEvent(s, ev('ColonisationContribution', { MarketID: 2, Contributions: [{ Name: '$steel_name;', Amount: 5 }] }, '2026-12-02T10:00:00Z'))
    applyEvent(s, ev('ColonisationConstructionDepot', { MarketID: 3, ConstructionProgress: 1, ConstructionComplete: true, ConstructionFailed: false, ResourcesRequired: [] }, '2026-12-03T10:00:00Z'))
    expect(activeBuilds(s).map((b) => b.marketId)).toEqual([2, 1])
  })
})
