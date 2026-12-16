import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { applyEvent, createState, type JEvent } from '../src/main/journal/reducer'
import { sanitizeBuilds } from '../src/shared/builds'
import { HULLS, edit, figures, fromSaved, fromShip, optionsFor, ownedModules, rankLock, slotChanges, stock, toSaved, toSpend } from '../src/shared/shipbuild'

// The last Loadout of each of the owner's ships, without ship names or idents.
const LOADOUTS: JEvent[] = JSON.parse(readFileSync(new URL('./fixtures/loadouts.json', import.meta.url), 'utf8'))

function fleet() {
  const s = createState()
  for (const e of LOADOUTS) applyEvent(s, { ...e, timestamp: '2026-12-01T10:00:00Z', event: 'Loadout' })
  return s
}

describe('ship planner', () => {
  it('knows every hull, the newest included', () => {
    const types = HULLS.map((h) => h.type)
    expect(types).toContain('anacondamkii')
    expect(types).toContain('mediumtransport01')
    expect(HULLS.length).toBeGreaterThanOrEqual(49)
  })

  it('matches the game\'s own figures for every fleet ship, rebuilt from journal state', () => {
    const s = fleet()
    for (const e of LOADOUTS) {
      const b = fromShip(s.ships[String(e.ShipID)])
      expect(b, e.Ship).toBeDefined()
      const f = figures(b!)
      expect(f.jump.max, e.Ship).toBeCloseTo(e.MaxJumpRange, 2)
      expect(f.mass.unladen, e.Ship).toBeCloseTo(e.UnladenMass, 1)
      expect(f.cargo, e.Ship).toBe(e.CargoCapacity)
      expect(f.fuel, e.Ship).toBe(e.FuelCapacity.Main)
    }
  })

  it('works out every figure for a stock hull', () => {
    const f = figures(stock('cobramkiii')!)
    expect(f.hull).toBeGreaterThan(0)
    expect(f.rebuy).toBeCloseTo(f.total * 0.05, 0)
    expect(f.power.available).toBeGreaterThan(0)
    expect(f.shields?.strength).toBeGreaterThan(0)
    expect(f.armour.hitPoints).toBeGreaterThan(0)
    expect(f.speed?.speed).toBeGreaterThan(0)
    expect(f.jump.laden).toBeLessThanOrEqual(f.jump.unladen)
    expect(f.problems).toEqual([])
  })

  it('offers only modules that fit the slot', () => {
    const b = stock('cobramkiii')!
    const small = b.slots().find((x) => x.kind === 'optional' && x.size === 2)!
    const options = optionsFor(b, small.key).flatMap((f) => f.options)
    expect(options.length).toBeGreaterThan(0)
    expect(options.every((o) => o.module.class <= 2)).toBe(true)
    const hardpoint = optionsFor(b, 'MediumHardpoint1').flatMap((f) => f.options)
    expect(hardpoint.some((o) => /fueltank/i.test(o.module.symbol))).toBe(false)
    expect(hardpoint.filter((o) => o.current)).toHaveLength(1)
  })

  it('refuses a module that doesn\'t fit', () => {
    const b = stock('cobramkiii')!
    const tank = optionsFor(b, 'Slot05_Size2').flatMap((f) => f.options).find((o) => /fueltank/i.test(o.module.symbol))!.module
    expect(() => edit(b, (c) => c.setModule('MediumHardpoint1', tank))).toThrow()
    const after = edit(b, (c) => c.setModule('Slot05_Size2', tank))
    expect(after.fittedModuleAt('Slot05_Size2')?.symbol).toBe(tank.symbol)
    expect(b.fittedModuleAt('Slot05_Size2')).toBeNull()
  })

  it('counts only what you don\'t own in the cost to spend', () => {
    const s = fleet()
    const sh = s.ships[String(LOADOUTS[0].ShipID)]
    const b = fromShip(sh)!
    expect(toSpend(b, sh, s)).toBe(0)
    const slot = b.slots().find((x) => x.kind === 'optional' && x.module && x.removable)!
    const pick = optionsFor(b, slot.key).flatMap((f) => f.options).find((o) => !o.current && o.cost > 0)!
    const changed = edit(b, (c) => c.setModule(slot.key, pick.module))
    expect(toSpend(changed, sh, s)).toBe(pick.cost)
    s.storedModules.push({ item: pick.module.symbol.toLowerCase(), label: pick.label, storageSlot: 1, system: 'Shinrarta Dezhra' })
    expect(toSpend(changed, sh, s)).toBe(0)
    expect(ownedModules(s).get(pick.module.symbol.toLowerCase())).toBe('In storage at Shinrarta Dezhra')
    expect(slotChanges(b, changed)).toHaveLength(1)
    expect(toSpend(stock('cobramkiii')!, undefined, s)).toBeGreaterThan(0)
  })

  it('saves a build and reads it back the same', () => {
    const s = fleet()
    const b = fromShip(s.ships[String(LOADOUTS[1].ShipID)])!
    const [saved] = sanitizeBuilds([{ id: 'b1', name: ' Explorer ', loadout: toSaved(b), savedAt: '2026-12-16T10:00:00Z', shipId: 2 }])
    expect(saved.name).toBe('Explorer')
    const back = fromSaved(saved.loadout)!
    expect(figures(back).jump.max).toBeCloseTo(figures(b).jump.max, 6)
    expect(slotChanges(b, back)).toEqual([])
  })

  it('drops malformed builds', () => {
    expect(sanitizeBuilds('x')).toEqual([])
    expect(sanitizeBuilds([{ id: 'a', name: 'n', loadout: { Ship: 'asp', Modules: 'no' } }])).toEqual([])
    expect(sanitizeBuilds([{ id: 'a', name: '', loadout: { Ship: 'asp', Modules: [] } }])).toEqual([])
    const [b] = sanitizeBuilds([{ id: 'a', name: 'n', loadout: { Ship: 'asp', Modules: [{ Slot: 'x y', Item: 'a' }, { Slot: 'Armour', Item: 'Asp_Armour_Grade1', Priority: 9 }] } }])
    expect(b.loadout.Modules).toEqual([{ Slot: 'Armour', Item: 'Asp_Armour_Grade1' }])
  })

  it('says which hulls need a navy rank you don\'t have', () => {
    const s = createState()
    expect(rankLock('federation_corvette', s)).toMatch(/Rear Admiral/)
    s.ranks.Federation = { rank: 12, progress: 0 }
    expect(rankLock('federation_corvette', s)).toBeUndefined()
    expect(rankLock('asp', s)).toBeUndefined()
  })
})
