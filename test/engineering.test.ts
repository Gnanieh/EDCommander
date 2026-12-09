import { describe, expect, it } from 'vitest'
import { applyEvent, createState, type JEvent } from '../src/main/journal/reducer'
import { BLUEPRINTS, EXPERIMENTALS, pinNeeds, pinPlan, sanitizePins, tradeOptions, tradeRate, type Pin } from '../src/shared/engineering'
import { MATERIALS } from '../src/shared/names'

const ev = (event: string, rest: Record<string, unknown> = {}): JEvent => ({ timestamp: '2026-12-01T10:00:00Z', event, ...rest })

function commander(manufactured: [string, number][] = [], level = 5, quality = 0.6) {
  const s = createState()
  applyEvent(s, ev('LoadGame', { Commander: 'Test', Ship: 'krait_mkii', ShipID: 3 }))
  applyEvent(s, ev('Loadout', {
    ShipID: 3, Ship: 'krait_mkii',
    Modules: [{ Slot: 'FrameShiftDrive', Item: 'int_hyperdrive_size5_class5', On: true, Engineering: { BlueprintName: 'FSD_LongRange', Level: level, Quality: quality, Engineer: 'Felicity Farseer', Modifiers: [] } }]
  }))
  applyEvent(s, ev('Materials', {
    Raw: [{ Name: 'carbon', Count: 200 }],
    Manufactured: manufactured.map(([Name, Count]) => ({ Name, Count })),
    Encoded: []
  }))
  return s
}

describe('engineering data', () => {
  it('maps every recipe to known materials, keyed by the journal blueprint name', () => {
    expect(Object.keys(BLUEPRINTS)).toContain('FSD_LongRange')
    expect(BLUEPRINTS.MC_Overcharged).toBeUndefined()
    for (const bp of Object.values(BLUEPRINTS)) {
      for (const cost of Object.values(bp.grades)) for (const sym of Object.keys(cost)) expect(MATERIALS[sym], sym).toBeDefined()
      for (const x of bp.x ?? []) expect(EXPERIMENTALS[x], x).toBeDefined()
    }
    for (const x of Object.values(EXPERIMENTALS)) for (const sym of Object.keys(x.cost)) expect(MATERIALS[sym], sym).toBeDefined()
  })

  it('gives each tradeable material a category, one per grade in its row', () => {
    const rows = new Map<string, number[]>()
    for (const m of Object.values(MATERIALS)) {
      if (!m.category) continue
      const k = `${m.type}/${m.category}`
      rows.set(k, [...(rows.get(k) ?? []), m.grade].sort())
    }
    expect(rows.size).toBe(7 + 10 + 6)
    for (const [k, grades] of rows) expect(grades, k).toEqual(k.startsWith('Raw') ? [1, 2, 3, 4] : [1, 2, 3, 4, 5])
    expect(MATERIALS.guardian_powercell.category).toBeUndefined()
  })
})

describe('material trader', () => {
  it('trades up 6:1 and down 1:3 per grade in the same category', () => {
    expect(tradeRate('chemicalprocessors', 'chemicaldistillery')).toEqual({ give: 6, get: 1 })
    expect(tradeRate('chemicalstorageunits', 'chemicaldistillery')).toEqual({ give: 36, get: 1 })
    expect(tradeRate('chemicaldistillery', 'chemicalprocessors')).toEqual({ give: 1, get: 3 })
    expect(tradeRate('pharmaceuticalisolators', 'chemicalprocessors')).toEqual({ give: 1, get: 27 })
    expect(tradeRate('carbon', 'vanadium')).toEqual({ give: 6, get: 1 })
  })

  it('costs 6 times as much across categories of the same type', () => {
    expect(tradeRate('thermicalloys', 'chemicalmanipulators')).toEqual({ give: 6, get: 1 })
    expect(tradeRate('militarygradealloys', 'chemicalmanipulators')).toEqual({ give: 2, get: 1 })
    expect(tradeRate('precipitatedalloys', 'chemicalmanipulators')).toEqual({ give: 36, get: 1 })
    expect(tradeRate('phosphorus', 'vanadium')).toEqual({ give: 36, get: 1 })
  })

  it("won't trade across types, the same material, or Guardian and unknown materials", () => {
    expect(tradeRate('carbon', 'chemicalprocessors')).toBeNull()
    expect(tradeRate('chemicalprocessors', 'chemicalprocessors')).toBeNull()
    expect(tradeRate('guardian_powercell', 'chemicalstorageunits')).toBeNull()
    expect(tradeRate('chemicalstorageunits', 'guardian_powercell')).toBeNull()
    expect(tradeRate('nope', 'chemicalprocessors')).toBeNull()
  })

  it('lists held sources best first, in whole trades, and keeps what you reserve', () => {
    const s = commander([['chemicaldistillery', 30], ['pharmaceuticalisolators', 2], ['thermicalloys', 12], ['chemicalstorageunits', 100], ['guardian_powercell', 5]])
    const opts = tradeOptions(s, 'chemicalmanipulators', 3)
    expect(opts.map((o) => [o.from, o.give, o.get, o.can, o.cost])).toEqual([
      ['pharmaceuticalisolators', 1, 3, 6, 1],
      ['chemicaldistillery', 6, 1, 5, 18],
      ['thermicalloys', 6, 1, 2, 18]
    ])
    expect(tradeOptions(s, 'chemicalmanipulators', 3, { pharmaceuticalisolators: 2 })[0].from).toBe('chemicaldistillery')
    expect(tradeOptions(s, 'guardian_powercell', 1)).toEqual([])
  })
})

describe('pinned blueprints', () => {
  const fresh: Pin = { id: 'a', blueprint: 'FSD_LongRange', grade: 5 }
  const fitted: Pin = { id: 'b', blueprint: 'FSD_LongRange', grade: 5, ship: 3, slot: 'FrameShiftDrive', experimental: 'special_fsd_heavy' }

  it('estimates grade N at N rolls, from 0 or from the fitted module', () => {
    const s = commander()
    expect(pinPlan(fresh, s)?.steps).toEqual([{ grade: 1, rolls: 1 }, { grade: 2, rolls: 2 }, { grade: 3, rolls: 3 }, { grade: 4, rolls: 4 }, { grade: 5, rolls: 5 }])
    expect(pinPlan(fitted, s)).toMatchObject({ level: 5, quality: 0.6, steps: [{ grade: 5, rolls: 2 }], experimental: 'special_fsd_heavy' })
    expect(pinPlan(fitted, commander([], 3, 1))?.steps).toEqual([{ grade: 4, rolls: 4 }, { grade: 5, rolls: 5 }])
    // A module with another blueprint starts again from grade 1.
    expect(pinPlan({ ...fitted, blueprint: 'FSD_FastBoot' }, s)?.steps).toHaveLength(5)
    expect(pinPlan({ ...fresh, blueprint: 'Gone' }, s)).toBeUndefined()
  })

  it('treats a fitted module without a BlueprintName as another blueprint', () => {
    const s = commander()
    delete (s.ships['3'].modules[0].eng as Partial<{ blueprint: string }>).blueprint
    expect(pinPlan(fitted, s)?.steps).toHaveLength(5)
  })

  it('drops the experimental once the fitted module has it', () => {
    const s = commander()
    s.ships['3'].modules[0].eng!.experimental = 'Mass Manager'
    expect(pinPlan(fitted, s)?.experimental).toBeUndefined()
  })

  it('sums all pins to the next grade and to the target, against what you hold', () => {
    const s = commander([['chemicalprocessors', 10]])
    applyEvent(s, ev('MaterialCollected', { Category: 'Raw', Name: 'arsenic', Count: 3 }))
    const needs = Object.fromEntries(pinNeeds([fresh, fitted], s).map((n) => [n.sym, n]))
    expect(needs.disruptedwakeechoes).toEqual({ sym: 'disruptedwakeechoes', next: 1, target: 3 + 5, held: 0, missing: 8 })
    expect(needs.arsenic).toEqual({ sym: 'arsenic', next: 2, target: 5 + 2, held: 3, missing: 4 })
    expect(needs.chemicalprocessors).toMatchObject({ next: 0, target: 5, held: 10, missing: 0 })
    expect(needs.galvanisingalloys).toMatchObject({ next: 0, target: 3 })
    expect(pinNeeds([fresh, fitted], s).at(-1)?.missing).toBe(0)
  })

  it('counts the experimental as the next step when the grades are done', () => {
    const s = commander([], 5, 1)
    expect(pinNeeds([fitted], s).map((n) => [n.sym, n.next])).toEqual(expect.arrayContaining([['galvanisingalloys', 3], ['disruptedwakeechoes', 5]]))
  })

  it('sanitizes pins from disk or IPC', () => {
    expect(sanitizePins('junk')).toEqual([])
    expect(sanitizePins([
      fitted,
      { id: 'x', blueprint: 'Nope', grade: 1 },
      { id: 'y', blueprint: 'ShieldCellBank_Rapid', grade: 5 },
      { id: 'z', blueprint: '__proto__', grade: 1 },
      { id: 'd', blueprint: 'FSD_LongRange', grade: 3, experimental: 'special_shieldbooster_thermic', slot: 'Slot01' },
      { id: 'f', blueprint: 'FSD_LongRange', grade: 2, ship: 1, slot: '../../evil' },
      null,
      'junk'
    ])).toEqual([
      fitted,
      { id: 'd', blueprint: 'FSD_LongRange', grade: 3 },
      { id: 'f', blueprint: 'FSD_LongRange', grade: 2 }
    ])
  })
})
