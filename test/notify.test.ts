import { describe, expect, it } from 'vitest'
import { applyEvent, applyStatusFile, createState, type JEvent } from '../src/main/journal/reducer'
import { Alerts, questAlert, sanitizePrefs } from '../src/shared/notify'
import type { Quest } from '../src/shared/quests'
import { FLAG, FLAG2 } from '../src/shared/status'

const T0 = Date.parse('2026-12-01T10:00:00Z')
const at = (min: number) => new Date(T0 + min * 60_000).toISOString()
const ev = (event: string, rest: Record<string, unknown> = {}, min = 0): JEvent => ({ timestamp: at(min), event, ...rest })

function playing() {
  const s = createState()
  applyEvent(s, ev('Fileheader', { gameversion: '4.0' }))
  applyEvent(s, ev('LoadGame', { Commander: 'X', Ship: 'krait_mkii', ShipID: 3 }))
  applyEvent(s, ev('Loadout', { ShipID: 3, Ship: 'krait_mkii', FuelCapacity: { Main: 32, Reserve: 0.6 }, Modules: [] }))
  return s
}

const accept = (id: number, name: string, expiryMin: number) =>
  ev('MissionAccepted', { MissionID: id, Name: 'Mission_Courier', LocalisedName: name, Faction: 'F', DestinationSystem: 'Sol', Expiry: at(expiryMin), Reward: 1000 })

const status = (flags: number, fuel: number, min: number, flags2 = 0): JEvent => ({ timestamp: at(min), event: 'Status', Flags: flags, Flags2: flags2, Fuel: { FuelMain: fuel, FuelReservoir: 0.5 } })
const SHIP = 1 << FLAG.InShip
const LOW = SHIP | (1 << FLAG.LowFuel)

describe('notifications', () => {
  it('warns once when a mission has 30 minutes or less left', () => {
    const s = playing()
    applyEvent(s, accept(1, 'Deliver data', 60))
    const a = new Alerts()
    expect(a.check(s, T0)).toEqual([])
    const [w] = a.check(s, T0 + 35 * 60_000)
    expect(w).toMatchObject({ kind: 'missions', title: 'Mission expires in 25 min', hash: 'missions' })
    expect(w.body).toContain('Sol')
    expect(a.check(s, T0 + 40 * 60_000)).toEqual([])
  })

  it('groups missions that come due together and skips expired or finished ones', () => {
    const s = playing()
    applyEvent(s, accept(1, 'A', 20))
    applyEvent(s, accept(2, 'B', 10))
    applyEvent(s, accept(3, 'C', -5))
    applyEvent(s, accept(4, 'D', 15))
    applyEvent(s, ev('MissionCompleted', { MissionID: 4, Name: 'Mission_Courier', Reward: 1000 }))
    const [w, ...rest] = new Alerts().check(s, T0)
    expect(rest).toEqual([])
    expect(w.title).toBe('2 missions expire within 30 min')
    expect(w.body).toBe('B (10 min)\nA (20 min)')
  })

  it('skips missions that are ready to hand in or failed', () => {
    const s = playing()
    applyEvent(s, accept(1, 'A', 20))
    applyEvent(s, accept(2, 'B', 20))
    applyEvent(s, ev('MissionRedirected', { MissionID: 1, Name: 'Mission_Courier', NewDestinationSystem: 'Sol', NewDestinationStation: 'Galileo' }))
    applyEvent(s, ev('MissionFailed', { MissionID: 2, Name: 'Mission_Courier' }))
    expect(Object.values(s.missions).map((m) => m.state)).toEqual(['complete', 'failed'])
    expect(new Alerts().check(s, T0)).toEqual([])
  })

  it('stays quiet while the game is not running', () => {
    const s = playing()
    applyEvent(s, accept(1, 'A', 20))
    applyEvent(s, ev('Shutdown'))
    expect(new Alerts().check(s, T0)).toEqual([])
    // A crash leaves no Shutdown: hours with no events count as not running too.
    const s2 = playing()
    applyEvent(s2, accept(1, 'A', 300))
    expect(new Alerts().check(s2, T0 + 280 * 60_000)).toEqual([])
  })

  it('warns of low fuel once, and again only after the tank was above 25%', () => {
    const s = playing()
    const a = new Alerts()
    applyStatusFile(s, status(LOW, 6.2, 1))
    const [w] = a.check(s, T0 + 60_000)
    expect(w).toMatchObject({ kind: 'fuel', title: 'Low fuel' })
    expect(w.body).toContain('6.2 t of 32 t')
    applyStatusFile(s, status(LOW, 5.9, 2))
    expect(a.check(s, T0 + 2 * 60_000)).toEqual([])
    applyStatusFile(s, status(SHIP, 30, 3))
    expect(a.check(s, T0 + 3 * 60_000)).toEqual([])
    applyStatusFile(s, status(LOW, 7, 4))
    expect(a.check(s, T0 + 4 * 60_000)).toHaveLength(1)
  })

  it('ignores a low-fuel flag in an old Status.json', () => {
    const s = playing()
    applyStatusFile(s, status(LOW, 6, 0))
    applyEvent(s, ev('Music', { MusicTrack: 'x' }, 30))
    expect(new Alerts().check(s, T0 + 30 * 60_000)).toEqual([])
  })

  it('watches only the tank of the ship you fly', () => {
    const s = playing()
    const a = new Alerts()
    applyStatusFile(s, status(LOW, 6, 1))
    expect(a.check(s, T0 + 60_000)).toHaveLength(1)
    // The main menu (Flags 0), an SRV or a taxi says nothing about your ship, so it doesn't warn twice.
    const away: [number, number][] = [[0, 0], [1 << FLAG.InSrv, 0], [SHIP, 1 << FLAG2.InTaxi]]
    for (const [flags, flags2] of away) {
      applyStatusFile(s, status(flags, 0.4, 2, flags2))
      expect(a.check(s, T0 + 2 * 60_000)).toEqual([])
      applyStatusFile(s, status(LOW, 6, 3))
      expect(a.check(s, T0 + 3 * 60_000)).toEqual([])
    }
    // A low taxi, SRV or crewmate's ship isn't yours to refuel.
    const notYours: [number, number][] = [[LOW, 1 << FLAG2.InTaxi], [LOW, 1 << FLAG2.InMulticrew], [(1 << FLAG.InSrv) | (1 << FLAG.LowFuel), 0]]
    for (const [flags, flags2] of notYours) {
      applyStatusFile(s, status(flags, 0.4, 4, flags2))
      expect(new Alerts().check(s, T0 + 4 * 60_000)).toEqual([])
    }
  })

  it('names the quest steps latching just marked done', () => {
    const q = (done: boolean[]): Quest => ({
      id: 'q1', template: 't', title: 'Get to Elite', createdAt: at(0),
      steps: done.map((d, i) => ({ id: `s${i}`, title: `Step ${i + 1}`, done: d }))
    })
    expect(questAlert([q([false, false])], [q([true, false])])).toMatchObject({ title: 'Quest step done', body: 'Step 1\nGet to Elite', hash: 'missions-quests' })
    expect(questAlert([q([false, false])], [q([true, true])])?.title).toBe('2 quest steps done')
    expect(questAlert([q([true, false])], [q([true, false])])).toBeUndefined()
  })

  it('keeps every kind on unless it was turned off', () => {
    expect(sanitizePrefs(undefined)).toEqual({ missions: true, fuel: true, quests: true })
    expect(sanitizePrefs({ fuel: false, quests: 'no' })).toEqual({ missions: true, fuel: false, quests: true })
  })
})
