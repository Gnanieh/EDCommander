import { appendFile, cp, mkdtemp, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { applyCargoFile, applyEvent, applyNavRouteFile, applyStatusFile, createState, type JEvent } from '../src/main/journal/reducer'
import { journalKey } from '../src/main/journal/folder'
import { JournalService } from '../src/main/journal/service'
import { moduleName, blueprintName, commodityName, isRareCommodity, materialInfo, microName } from '../src/shared/names'
import { has, FLAG, isInTransit, isScoopable, modeLabel } from '../src/shared/status'
import { unbankedTotals } from '../src/shared/unbanked'
import { miningTotals } from '../src/shared/mining'

const ev = (event: string, rest: Record<string, unknown> = {}): JEvent => ({ timestamp: '2026-12-01T10:00:00Z', event, ...rest })

describe('star classes', () => {
  it('counts main sequence stars and their giants as scoopable, and nothing that only starts with the same letter', () => {
    for (const c of ['K', 'G', 'B', 'F', 'O', 'A', 'M', 'M_RedGiant', 'K_OrangeGiant', 'A_BlueWhiteSuperGiant']) expect(isScoopable(c), c).toBe(true)
    for (const c of ['AeBe', 'MS', 'S', 'TTS', 'L', 'T', 'Y', 'N', 'DA', 'H', '', undefined]) expect(isScoopable(c), c).toBe(false)
  })
})

describe('reducer', () => {
  it('tracks materials and respects grade caps', () => {
    const s = createState()
    applyEvent(s, ev('Materials', { Raw: [{ Name: 'iron', Count: 295 }], Manufactured: [], Encoded: [] }))
    applyEvent(s, ev('MaterialCollected', { Category: 'Raw', Name: 'iron', Count: 10 }))
    expect(s.materials.Raw.iron).toBe(300)
    applyEvent(s, ev('EngineerCraft', { Module: 'x', Level: 1, Ingredients: [{ Name: 'iron', Count: 20 }] }))
    expect(s.materials.Raw.iron).toBe(280)
    applyEvent(s, ev('MaterialTrade', { Paid: { Material: 'iron', Category: 'Raw', Quantity: 6 }, Received: { Material: 'nickel', Category: 'Raw', Quantity: 2 } }))
    expect(s.materials.Raw.iron).toBe(274)
    expect(s.materials.Raw.nickel).toBe(2)
  })

  it('leaves out the hops already flown when NavRoute.json is read mid-route', () => {
    const file = ev('NavRoute', { Route: ['A', 'B', 'C', 'D'].map((n) => ({ StarSystem: n, StarClass: 'K', StarPos: [0, 0, 0] })) })
    const hopsFrom = (system: string) => {
      const s = createState()
      applyEvent(s, ev('Location', { StarSystem: system, StarPos: [0, 0, 0] }))
      applyNavRouteFile(s, file)
      return s.navRoute.map((h) => h.system)
    }
    expect(hopsFrom('A')).toEqual(['B', 'C', 'D'])
    expect(hopsFrom('C')).toEqual(['D'])
    expect(hopsFrom('D')).toEqual([])
    // Off the route: nothing is known to be flown, so it shows whole.
    expect(hopsFrom('X')).toEqual(['A', 'B', 'C', 'D'])
  })

  it('leaves your ship where it is while you ride a taxi', () => {
    // The order of the owner's real journal, 2026-12-08.
    const s = createState()
    applyEvent(s, ev('Docked', { StarSystem: 'Diaguandri', StationName: 'Ray Gateway', MarketID: 1, Taxi: false }))
    applyEvent(s, ev('Loadout', { ShipID: 14, Ship: 'anaconda', Modules: [] }))
    applyEvent(s, ev('Embark', { StarSystem: 'Diaguandri', StationName: 'Ray Gateway', Taxi: true }))
    applyEvent(s, ev('Undocked', { StationName: 'Ray Gateway', Taxi: true }))
    applyEvent(s, ev('FSDJump', { StarSystem: 'Sol', StarPos: [0, 0, 0], Taxi: true }))
    applyEvent(s, ev('Docked', { StarSystem: 'Sol', StationName: 'M.Gorbachev', MarketID: 2, Taxi: true }))
    applyEvent(s, ev('Disembark', { StarSystem: 'Sol', StationName: 'M.Gorbachev', Taxi: true }))
    expect(s.location.station).toBe('M.Gorbachev')
    expect(s.ships['14']).toMatchObject({ system: 'Diaguandri', station: 'Ray Gateway', marketId: 1 })
    // Logging in on foot says Taxi: false, but the ship is still where you left it.
    applyEvent(s, ev('Location', { StarSystem: 'Sol', StarPos: [0, 0, 0], Docked: true, StationName: 'M.Gorbachev', MarketID: 2, Taxi: false, OnFoot: true }))
    expect(s.ships['14'].system).toBe('Diaguandri')
    // Taking another ship here: that one is with you, the old one stays.
    applyEvent(s, ev('ShipyardSwap', { ShipID: 6, ShipType: 'asp', StoreShipID: 14, StoreOldShip: 'Anaconda' }))
    expect(s.ships['14'].station).toBe('Ray Gateway')
    expect(s.ships['6']).toMatchObject({ system: 'Sol', station: 'M.Gorbachev' })
  })

  it('leaves the old ship behind when you buy one where the taxi took you', () => {
    const s = createState()
    applyEvent(s, ev('Docked', { StarSystem: 'Diaguandri', StationName: 'Ray Gateway', MarketID: 1, Taxi: false }))
    applyEvent(s, ev('Loadout', { ShipID: 14, Ship: 'anaconda', Modules: [] }))
    applyEvent(s, ev('Embark', { Taxi: true }))
    applyEvent(s, ev('Docked', { StarSystem: 'Sol', StationName: 'M.Gorbachev', MarketID: 2, Taxi: true }))
    applyEvent(s, ev('ShipyardBuy', { ShipType: 'asp', ShipPrice: 1, StoreShipID: 14, StoreOldShip: 'Anaconda' }))
    applyEvent(s, ev('ShipyardNew', { NewShipID: 20, ShipType: 'asp' }))
    expect(s.ships['14']).toMatchObject({ system: 'Diaguandri', station: 'Ray Gateway' })
    expect(s.ships['20']).toMatchObject({ system: 'Sol', station: 'M.Gorbachev' })
  })

  it('follows your ship again once you board it after a taxi', () => {
    const s = createState()
    applyEvent(s, ev('Docked', { StarSystem: 'Diaguandri', StationName: 'Ray Gateway', MarketID: 1, Taxi: false }))
    applyEvent(s, ev('Loadout', { ShipID: 14, Ship: 'anaconda', Modules: [] }))
    applyEvent(s, ev('Embark', { Taxi: true }))
    applyEvent(s, ev('Docked', { StarSystem: 'Diaguandri', StationName: 'Ray Gateway', MarketID: 1, Taxi: true }))
    applyEvent(s, ev('Embark', { Taxi: false, ID: 14 }))
    applyEvent(s, ev('FSDJump', { StarSystem: 'Sol', StarPos: [0, 0, 0], Taxi: false }))
    expect(s.ships['14'].system).toBe('Sol')
  })

  it('keeps the destination of a ship in transit and shows it there once it arrives', () => {
    const s = createState()
    applyEvent(s, ev('Docked', { StarSystem: 'Sol', StationName: 'M.Gorbachev', MarketID: 2 }))
    applyEvent(s, ev('ShipyardTransfer', { ShipID: 14, ShipType: 'Anaconda', System: 'Diaguandri', TransferTime: 1573 }))
    // The game leaves the system out while a ship is on its way.
    applyEvent(s, ev('StoredShips', { StarSystem: 'Sol', StationName: 'M.Gorbachev', MarketID: 2, ShipsHere: [], ShipsRemote: [{ ShipID: 14, ShipType: 'Anaconda', InTransit: true, Value: 5, Hot: false }] }))
    const sh = s.ships['14']
    expect(sh).toMatchObject({ system: 'Sol', station: 'M.Gorbachev', marketId: 2, inTransit: true, value: 5 })
    expect(isInTransit(sh, Date.parse('2026-12-01T10:26:12Z'))).toBe(true)
    expect(isInTransit(sh, Date.parse('2026-12-01T10:26:13Z'))).toBe(false)
    applyEvent(s, ev('StoredShips', { StarSystem: 'Lave', StationName: 'Lave Station', MarketID: 3, ShipsHere: [], ShipsRemote: [{ ShipID: 14, ShipType: 'Anaconda', StarSystem: 'Sol', ShipMarketID: 2, Value: 5, Hot: false }] }))
    expect(sh).toMatchObject({ system: 'Sol', inTransit: false })
  })

  it('follows ships through swaps, transfers and sales', () => {
    const s = createState()
    applyEvent(s, ev('Docked', { StarSystem: 'Diaguandri', StationName: 'Ray Gateway', MarketID: 1 }))
    applyEvent(s, ev('Loadout', { ShipID: 9, Ship: 'federation_dropship_mkii', Modules: [] }))
    applyEvent(s, ev('ShipyardSwap', { ShipID: 14, ShipType: 'ferdelance', StoreShipID: 9, StoreOldShip: 'federation_dropship_mkii' }))
    expect(s.currentShipId).toBe(14)
    expect(s.ships['9'].station).toBe('Ray Gateway')
    applyEvent(s, ev('ShipyardSell', { SellShipID: 9, ShipType: 'federation_dropship_mkii', ShipPrice: 1 }))
    expect(s.ships['9']).toBeUndefined()
    expect(s.soldShips[0].id).toBe(9)
  })

  it('keeps an engineered module\'s experimental name and symbol', () => {
    const s = createState()
    applyEvent(s, ev('Loadout', {
      ShipID: 3, Ship: 'asp', Modules: [{
        Slot: 'FrameShiftDrive', Item: 'Int_Hyperdrive_Size5_Class5', On: true, Priority: 0,
        Engineering: { BlueprintName: 'FSD_LongRange', Level: 5, Quality: 1, ExperimentalEffect: 'special_fsd_heavy', ExperimentalEffect_Localised: 'Mass Manager', Modifiers: [] }
      }]
    }))
    const eng = s.ships['3'].modules[0].eng
    expect(eng?.experimental).toBe('Mass Manager')
    expect(eng?.experimentalSymbol).toBe('special_fsd_heavy')
  })

  it('consumes the nav route as you jump', () => {
    const s = createState()
    s.location.system = 'A'
    applyNavRouteFile(s, ev('NavRoute', { Route: ['A', 'B', 'C'].map((n) => ({ StarSystem: n, StarClass: 'K', StarPos: [0, 0, 0] })) }))
    expect(s.navRoute.map((h) => h.system)).toEqual(['B', 'C'])
    applyEvent(s, ev('FSDJump', { StarSystem: 'B', StarPos: [1, 0, 0], JumpDist: 5 }))
    expect(s.navRoute.map((h) => h.system)).toEqual(['C'])
    expect(s.session.jumps).toBe(1)
    expect(s.systems.B[3]).toBe(1)
  })

  it('reads Status.json flags', () => {
    const s = createState()
    applyStatusFile(s, ev('Status', { Flags: (1 << FLAG.Docked) | (1 << FLAG.InShip) | (1 << FLAG.ShieldsUp), Balance: 1234, Pips: [4, 4, 4] }))
    expect(has(s.status!.flags, FLAG.Docked)).toBe(true)
    expect(modeLabel(s.status!.flags, 0)).toBe('Docked')
    expect(s.commander.credits).toBe(1234)
  })

  it('tracks a mission from accept through redirect to complete', () => {
    const s = createState()
    applyEvent(s, ev('MissionAccepted', {
      MissionID: 1, Name: 'Mission_Assassinate_Legal_Corporate', LocalisedName: 'Take down Known Pirate: Jammy', Faction: 'UPF',
      DestinationSystem: 'Balante', DestinationStation: 'Laplace Ring', Target: 'Jammy', TargetType_Localised: 'Known Pirate',
      TargetFaction: 'Jet Posse', Expiry: '2026-12-02T10:00:00Z', Reward: 671848
    }))
    const m = s.missions['1']
    expect(m).toMatchObject({ name: 'Take down Known Pirate: Jammy', faction: 'UPF', system: 'Balante', station: 'Laplace Ring', reward: 671848, expiry: '2026-12-02T10:00:00Z', state: 'active' })
    expect(m.kills).toMatchObject({ target: 'Jammy', targetType: 'Known Pirate', faction: 'Jet Posse' })
    applyEvent(s, ev('MissionRedirected', { MissionID: 1, NewDestinationSystem: 'Diaguandri', NewDestinationStation: 'Ray Gateway', OldDestinationSystem: 'Balante', OldDestinationStation: '' }))
    expect(s.missions['1']).toMatchObject({ system: 'Diaguandri', station: 'Ray Gateway', state: 'complete', redirected: true })
    applyEvent(s, ev('MissionCompleted', { MissionID: 1, Reward: 671848 }))
    expect(s.missions['1']).toBeUndefined()
    expect(s.session.missionRewards).toBe(671848)
  })

  it('keeps passenger and cargo details', () => {
    const s = createState()
    applyEvent(s, ev('MissionAccepted', { MissionID: 2, Name: 'Mission_PassengerBulk', LocalisedName: '9 Tourists', PassengerCount: 9, PassengerType: 'Tourist', PassengerVIPs: false }))
    applyEvent(s, ev('MissionAccepted', { MissionID: 3, Name: 'Mission_Delivery', Commodity: '$Gold_Name;', Commodity_Localised: 'Gold', Count: 20 }))
    applyEvent(s, ev('CargoDepot', { MissionID: 3, UpdateType: 'Deliver', ItemsDelivered: 8, TotalItemsToDeliver: 20 }))
    expect(s.missions['2'].passengers).toEqual({ count: 9, type: 'Tourist', vip: undefined, wanted: undefined })
    expect(s.missions['3'].cargo).toEqual({ commodity: 'Gold', count: 20, delivered: 8 })
  })

  it('marks failed missions and drops abandoned ones', () => {
    const s = createState()
    applyEvent(s, ev('MissionAccepted', { MissionID: 4, Name: 'Mission_Massacre', KillCount: 9 }))
    applyEvent(s, ev('MissionAccepted', { MissionID: 5, Name: 'Mission_Massacre_Illegal_BLOPS' }))
    applyEvent(s, ev('MissionFailed', { MissionID: 4 }))
    applyEvent(s, ev('MissionAbandoned', { MissionID: 5 }))
    expect(s.missions['4'].state).toBe('failed')
    expect(s.missions['4'].kills?.count).toBe(9)
    expect(s.missions['5']).toBeUndefined()
  })

  it('prunes missions to the login Missions snapshot', () => {
    const s = createState()
    applyEvent(s, ev('MissionAccepted', { MissionID: 6, Name: 'Mission_Courier', LocalisedName: 'Courier', Expiry: '2026-12-03T10:00:00Z' }))
    applyEvent(s, ev('MissionAccepted', { MissionID: 7, Name: 'Mission_Courier', LocalisedName: 'Gone' }))
    applyEvent(s, ev('MissionAccepted', { MissionID: 8, Name: 'Mission_Courier', LocalisedName: 'Ran out', Expiry: '2026-12-03T10:00:00Z' }))
    applyEvent(s, ev('Missions', {
      Active: [
        { MissionID: 6, Name: 'Mission_Courier_name', PassengerMission: false, Expires: 3600 },
        { MissionID: 8, Name: 'Mission_Courier_name', PassengerMission: false, Expires: 0 },
        { MissionID: 9, Name: 'Mission_Assassinate_Planetary_Expansion_name', PassengerMission: false, Expires: 7200 }
      ],
      Failed: [], Complete: []
    }))
    expect(Object.keys(s.missions).sort()).toEqual(['6', '8', '9'])
    expect(s.missions['6'].expiry).toBe('2026-12-01T11:00:00.000Z')
    expect(s.missions['8'].expiry).toBe('2026-12-01T10:00:00Z')
    expect(s.missions['9']).toMatchObject({ name: 'Assassinate Planetary Expansion', state: 'active', expiry: '2026-12-01T12:00:00.000Z' })
    applyEvent(s, ev('Missions', { Active: [], Failed: [], Complete: [] }))
    expect(s.missions).toEqual({})
  })

  it('records a station on first dock', () => {
    const s = createState()
    applyEvent(s, ev('Docked', {
      StationName: 'Ray Gateway', StationType: 'Coriolis', StarSystem: 'Diaguandri', MarketID: 3223343616,
      StationFaction: { Name: 'Diaguandri Interstellar' }, StationEconomy_Localised: 'High Tech', StationGovernment_Localised: 'Corporate',
      StationAllegiance: 'Independent', StationServices: ['dock', 'commodities', 'outfitting', 'shipyard'], DistFromStarLS: 528.9,
      LandingPads: { Small: 4, Medium: 4, Large: 2 }
    }))
    expect(s.stations['3223343616']).toEqual({
      marketId: 3223343616, name: 'Ray Gateway', type: 'Coriolis', system: 'Diaguandri', faction: 'Diaguandri Interstellar',
      economy: 'High Tech', government: 'Corporate', allegiance: 'Independent', services: ['dock', 'commodities', 'outfitting', 'shipyard'],
      distanceLs: 528.9, pad: 'L', firstDocked: '2026-12-01T10:00:00Z', lastDocked: '2026-12-01T10:00:00Z', docks: 1
    })
  })

  it('updates last docked and the count on a repeat dock', () => {
    const s = createState()
    const dock = { StationName: 'Ray Gateway', StationType: 'Coriolis', StarSystem: 'Diaguandri', MarketID: 1, StationServices: ['dock'] }
    applyEvent(s, ev('Docked', dock))
    applyEvent(s, ev('Undocked', { StationName: 'Ray Gateway', MarketID: 1 }))
    applyEvent(s, { ...ev('Docked', { ...dock, StationServices: ['dock', 'shipyard'] }), timestamp: '2026-12-02T08:30:00Z' })
    const st = s.stations['1']
    expect(st.docks).toBe(2)
    expect(st.firstDocked).toBe('2026-12-01T10:00:00Z')
    expect(st.lastDocked).toBe('2026-12-02T08:30:00Z')
    expect(st.services).toEqual(['dock', 'shipyard'])
    expect(Object.keys(s.stations)).toEqual(['1'])
  })

  it('keeps a station with missing optional fields', () => {
    const s = createState()
    applyEvent(s, ev('Docked', { StationName: 'X7Z-B2K', MarketID: 3700000000 }))
    expect(s.stations['3700000000']).toMatchObject({ name: 'X7Z-B2K', services: [], docks: 1 })
    expect(s.stations['3700000000'].system).toBeUndefined()
    expect(s.stations['3700000000'].pad).toBeUndefined()
    // No MarketID: nothing to key on, so nothing is recorded.
    applyEvent(s, ev('Docked', { StationName: 'Nowhere' }))
    expect(Object.keys(s.stations)).toEqual(['3700000000'])
  })

  // Colonisation fixtures follow jixxed/ed-journal-schemas (with its examples) and kayahr/ed-journal.
  // The owner's journals have no colonisation events, so these shapes aren't checked against real play.
  const depot = (rest: Record<string, unknown> = {}) =>
    ev('ColonisationConstructionDepot', {
      MarketID: 4217038595,
      ConstructionProgress: 0.141462,
      ConstructionComplete: false,
      ConstructionFailed: false,
      ResourcesRequired: [
        { Name: '$aluminium_name;', Name_Localised: 'Aluminium', RequiredAmount: 43618, ProvidedAmount: 621, Payment: 3239 },
        { Name: '$CMMComposite_name;', Name_Localised: 'CMM Composite', RequiredAmount: 4000, ProvidedAmount: 4000, Payment: 6788 }
      ],
      ...rest
    })

  it('records a construction site from the depot snapshot', () => {
    const s = createState()
    applyEvent(s, ev('Docked', { StarSystem: 'HIP 20485', StationName: '$EXT_PANEL_ColonisationShip; Kuo Base', StationName_Localised: 'System Colonisation Ship', MarketID: 4217038595 }))
    applyEvent(s, depot())
    const b = s.builds['4217038595']
    expect(b).toMatchObject({ marketId: 4217038595, progress: 0.141462, complete: false, failed: false, contributed: {} })
    // Symbols are cleaned and lower-cased, so they match Cargo.json names.
    expect(b.goods).toEqual([
      { name: 'aluminium', label: 'Aluminium', required: 43618, provided: 621 },
      { name: 'cmmcomposite', label: 'CMM Composite', required: 4000, provided: 4000 }
    ])
    expect(s.stations['4217038595'].system).toBe('HIP 20485')
    // The next snapshot replaces the goods and flags.
    applyEvent(s, depot({ ConstructionProgress: 1, ConstructionComplete: true, ResourcesRequired: [{ Name: '$Aluminium_name;', RequiredAmount: 43618, ProvidedAmount: 43618 }] }))
    expect(b.complete).toBe(true)
    expect(b.goods).toEqual([{ name: 'aluminium', label: 'Aluminium', required: 43618, provided: 43618 }])
    // No MarketID: nothing to key on.
    applyEvent(s, ev('ColonisationConstructionDepot', { ConstructionProgress: 0.5 }))
    expect(Object.keys(s.builds)).toEqual(['4217038595'])
  })

  it('adds your deliveries to the build until the next depot snapshot', () => {
    const s = createState()
    applyEvent(s, ev('Docked', { StationName: 'Kuo Base', MarketID: 4217038595 }))
    applyEvent(s, depot())
    applyEvent(s, ev('ColonisationContribution', { MarketID: 4217038595, Contributions: [{ Name: '$Aluminium_name;', Name_Localised: 'Aluminium', Amount: 724 }] }))
    const b = s.builds['4217038595']
    expect(b.goods[0].provided).toBe(621 + 724)
    expect(b.contributed).toEqual({ aluminium: 724 })
    expect(s.feed[0].text).toBe('Delivered 724 t Aluminium to Kuo Base')
    // Never more than the build asks for.
    applyEvent(s, ev('ColonisationContribution', { MarketID: 4217038595, Contributions: [{ Name: '$CMMComposite_name;', Amount: 10 }] }))
    expect(b.goods[1].provided).toBe(4000)
    expect(b.contributed).toEqual({ aluminium: 724, cmmcomposite: 10 })
  })

  it('keeps a delivery made before any depot snapshot', () => {
    const s = createState()
    applyEvent(s, ev('ColonisationContribution', { MarketID: 3705689344, Contributions: [{ Name: '$steel_name;', Name_Localised: 'Steel', Amount: 500 }, { Name: '$steel_name;', Amount: 0 }] }))
    expect(s.builds['3705689344']).toMatchObject({ goods: [], contributed: { steel: 500 } })
    expect(s.feed[0].text).toBe('Delivered 500 t Steel to a construction site')
  })

  it('holds bounty vouchers and combat bonds until redeemed per faction', () => {
    const s = createState()
    applyEvent(s, ev('Bounty', { Rewards: [{ Faction: 'UPF', Reward: 1000 }, { Faction: 'Alliance', Reward: 500 }], TotalReward: 1500, Target: 'cobramkiii' }))
    applyEvent(s, ev('Bounty', { Rewards: [{ Faction: 'UPF', Reward: 200 }], TotalReward: 200 }))
    applyEvent(s, ev('FactionKillBond', { Reward: 30000, AwardingFaction: '$faction_Federation;', AwardingFaction_Localised: 'Federation', VictimFaction: 'Empire' }))
    applyEvent(s, ev('CapShipBond', { Reward: 50000, AwardingFaction: 'Federation' }))
    expect(s.unbanked.bounties).toEqual({ UPF: 1200, Alliance: 500 })
    expect(s.unbanked.bonds).toEqual({ Federation: 80000 })
    applyEvent(s, ev('RedeemVoucher', { Type: 'bounty', Amount: 1200, Factions: [{ Faction: 'UPF', Amount: 1200 }] }))
    expect(s.unbanked.bounties).toEqual({ Alliance: 500 })
    applyEvent(s, ev('RedeemVoucher', { Type: 'CombatBond', Amount: 80000, Faction: 'Federation' }))
    expect(s.unbanked.bonds).toEqual({})
    // Interstellar Factors pays out with a broker cut: the vouchers are still gone.
    applyEvent(s, ev('RedeemVoucher', { Type: 'bounty', Amount: 375, Factions: [{ Faction: 'Alliance', Amount: 375 }], BrokerPercentage: 25 }))
    expect(unbankedTotals(s.unbanked).total).toBe(0)
  })

  it('tracks unsold exploration data by system and learns the payout per system', () => {
    const s = createState()
    const scan = (sys: string, id: number, rest: Record<string, unknown> = {}) => applyEvent(s, ev('Scan', { ScanType: 'Detailed', StarSystem: sys, BodyName: `${sys} ${id}`, BodyID: id, ...rest }))
    scan('A', 0, { WasDiscovered: false })
    scan('A', 1)
    scan('A', 1) // a rescan isn't new data
    scan('B', 0, { ScanType: 'AutoScan', WasDiscovered: true })
    scan('C', 0, { ScanType: 'NavBeaconDetail' })
    let t = unbankedTotals(s.unbanked)
    expect([t.systems, t.bodies, t.firstDiscoveries]).toEqual([2, 3, 1])
    expect(t.exploration).toBeUndefined() // no sales yet to estimate from
    applyEvent(s, ev('MultiSellExplorationData', { Discovered: [{ SystemName: 'A', NumBodies: 2 }], BaseValue: 9000, Bonus: 1000, TotalEarnings: 10000 }))
    expect(Object.keys(s.unbanked.exploration)).toEqual(['B'])
    t = unbankedTotals(s.unbanked)
    expect(t.perSystem).toBe(10000)
    expect(t.exploration).toBe(10000)
    applyEvent(s, ev('SellExplorationData', { Systems: ['B'], Discovered: [], BaseValue: 2000, Bonus: 0, TotalEarnings: 2000 }))
    expect(s.unbanked.exploration).toEqual({})
    expect(s.unbanked.explorationSold).toEqual({ systems: 2, credits: 12000 })
  })

  it('keeps your own body record through sales and death', () => {
    const s = createState()
    applyEvent(s, ev('FSDJump', { StarSystem: 'A', SystemAddress: 7, StarPos: [0, 0, 0] }))
    const scan = (id: number, rest: Record<string, unknown>) => applyEvent(s, ev('Scan', { ScanType: 'Detailed', StarSystem: 'A', SystemAddress: 7, BodyName: `A ${id}`, BodyID: id, ...rest }))
    scan(0, { ScanType: 'AutoScan', StarType: 'K', DistanceFromArrivalLS: 0 })
    scan(1, { PlanetClass: 'Earthlike body', DistanceFromArrivalLS: 512.3, TerraformState: '', WasDiscovered: false })
    scan(2, { PlanetClass: 'High metal content body', Landable: true, TerraformState: 'Terraformable' })
    scan(1, { PlanetClass: 'Earthlike body', WasDiscovered: true }) // a rescan after selling: still your discovery
    scan(3, {}) // belt cluster
    scan(4, { ScanType: 'NavBeaconDetail', PlanetClass: 'Icy body' })
    applyEvent(s, ev('SAAScanComplete', { BodyName: 'A 1', SystemAddress: 7, BodyID: 1 }))
    applyEvent(s, ev('SAAScanComplete', { BodyName: 'Z 1', SystemAddress: 99, BodyID: 1 })) // not the system you're in
    applyEvent(s, ev('Touchdown', { StarSystem: 'A', SystemAddress: 7, Body: 'A 2', BodyID: 2 }))
    applyEvent(s, ev('Touchdown', { StarSystem: 'A', SystemAddress: 7, Body: 'A 5', BodyID: 5 })) // landed, never scanned
    applyEvent(s, ev('MultiSellExplorationData', { Discovered: [{ SystemName: 'A', NumBodies: 3 }], TotalEarnings: 1 }))
    applyEvent(s, ev('Died', {}))
    expect(Object.keys(s.bodies)).toEqual(['A'])
    expect(s.bodies.A).toEqual([
      { id: 0, name: 'A 0', kind: 'K', star: true, distanceLs: 0 },
      { id: 1, name: 'A 1', kind: 'Earthlike body', distanceLs: 512.3, firstDiscovered: true, mapped: true },
      { id: 2, name: 'A 2', kind: 'High metal content body', landable: true, terraformable: true, landed: true },
      { id: 5, name: 'A 5', landed: true }
    ])
  })

  it('counts analysed organic samples and prices them from past sales', () => {
    const s = createState()
    const analyse = (species: string, name: string) => applyEvent(s, ev('ScanOrganic', { ScanType: 'Analyse', Genus: '$Codex_Ent_Bacterial_Genus_Name;', Species: species, Species_Localised: name, SystemAddress: 1, Body: 2 }))
    applyEvent(s, ev('ScanOrganic', { ScanType: 'Log', Species: '$Codex_Ent_Bacterial_12_Name;' }))
    analyse('$Codex_Ent_Bacterial_12_Name;', 'Bacterium Cerbrus')
    analyse('$Codex_Ent_Stratum_02_Name;', 'Stratum Paleas')
    expect(s.unbanked.organic.map((x) => x.name)).toEqual(['Bacterium Cerbrus', 'Stratum Paleas'])
    applyEvent(s, ev('SellOrganicData', { MarketID: 1, BioData: [{ Species: '$Codex_Ent_Bacterial_12_Name;', Value: 1689800, Bonus: 0 }] }))
    expect(s.unbanked.organic.map((x) => x.name)).toEqual(['Stratum Paleas'])
    expect(s.session.organic).toBe(1689800)
    expect(s.session.exploration).toBe(0)
    analyse('$Codex_Ent_Bacterial_12_Name;', 'Bacterium Cerbrus')
    const t = unbankedTotals(s.unbanked)
    expect([t.samples, t.organic, t.organicUnpriced]).toEqual([2, 1689800, 1])
  })

  it('counts samples on the organism you are scanning', () => {
    const s = createState()
    applyEvent(s, ev('Location', { StarSystem: 'LHS 1918', SystemAddress: 9 }))
    applyEvent(s, ev('Scan', { ScanType: 'Detailed', StarSystem: 'LHS 1918', BodyID: 5, BodyName: 'LHS 1918 B 3', PlanetClass: 'Rocky body' }))
    const scan = (ScanType: string, Species = '$Codex_Ent_Stratum_07_Name;', Body = 5) =>
      applyEvent(s, ev('ScanOrganic', { ScanType, Genus_Localised: 'Stratum', Species, Species_Localised: Species.includes('07') ? 'Stratum Tectonicas' : 'Bacterium Cerbrus', SystemAddress: 9, Body }))
    scan('Log')
    expect(s.bioScan).toMatchObject({ name: 'Stratum Tectonicas', genus: 'Stratum', body: 'LHS 1918 B 3', samples: 1, analysed: false })
    scan('Sample')
    scan('Sample')
    expect(s.bioScan?.samples).toBe(3)
    scan('Analyse')
    expect(s.bioScan).toMatchObject({ samples: 3, analysed: true })
    expect(s.feed[0].text).toBe('Analysed Stratum Tectonicas')
    // A Log of another species starts over, and so does a Sample on another body.
    scan('Log', '$Codex_Ent_Bacterial_12_Name;')
    scan('Sample', '$Codex_Ent_Bacterial_12_Name;')
    expect(s.bioScan).toMatchObject({ name: 'Bacterium Cerbrus', samples: 2 })
    scan('Log')
    expect(s.bioScan).toMatchObject({ name: 'Stratum Tectonicas', samples: 1 })
    scan('Sample', '$Codex_Ent_Stratum_07_Name;', 6)
    expect(s.bioScan).toMatchObject({ bodyId: 6, samples: 2, body: undefined })
    applyEvent(s, ev('Died', {}))
    expect(s.bioScan).toBeUndefined()
  })

  it('keeps bio signals per body and the species analysed there', () => {
    const s = createState()
    applyEvent(s, ev('FSDJump', { StarSystem: 'LHS 1918', SystemAddress: 9, StarPos: [0, 0, 0] }))
    const bio = (Count: number) => ({ Type: '$SAA_SignalType_Biological;', Type_Localised: 'Biological', Count })
    applyEvent(s, ev('FSSBodySignals', { SystemAddress: 9, BodyID: 5, BodyName: 'LHS 1918 B 3', Signals: [bio(2), { Type: '$SAA_SignalType_Human;', Count: 5 }] }))
    applyEvent(s, ev('FSSBodySignals', { SystemAddress: 9, BodyID: 6, BodyName: 'LHS 1918 B 4', Signals: [{ Type: '$PlanetaryMiningLocation_Name;', Count: 3 }] }))
    // Another system's event is left alone: the body would land in the wrong system.
    applyEvent(s, ev('FSSBodySignals', { SystemAddress: 10, BodyID: 1, BodyName: 'Elsewhere 1', Signals: [bio(1)] }))
    expect(s.bodies['LHS 1918'].map((b) => [b.name, b.bio?.signals])).toEqual([['LHS 1918 B 3', 2]])
    applyEvent(s, ev('SAASignalsFound', {
      SystemAddress: 9, BodyID: 5, BodyName: 'LHS 1918 B 3', Signals: [bio(2)],
      Genuses: [{ Genus: '$Codex_Ent_Stratum_Genus_Name;', Genus_Localised: 'Stratum' }, { Genus: '$Codex_Ent_Bacterial_Genus_Name;', Genus_Localised: 'Bacterium' }]
    }))
    const scan = (ScanType: string) => applyEvent(s, ev('ScanOrganic', { ScanType, Genus: '$Codex_Ent_Stratum_Genus_Name;', Genus_Localised: 'Stratum', Species: '$Codex_Ent_Stratum_07_Name;', Species_Localised: 'Stratum Tectonicas', SystemAddress: 9, Body: 5 }))
    scan('Log')
    expect(s.bodies['LHS 1918'][0].bio?.analysed).toEqual([])
    scan('Analyse')
    scan('Analyse')
    expect(s.bodies['LHS 1918'][0].bio).toEqual({
      signals: 2,
      genera: [{ id: '$Codex_Ent_Stratum_Genus_Name;', name: 'Stratum' }, { id: '$Codex_Ent_Bacterial_Genus_Name;', name: 'Bacterium' }],
      analysed: [{ genusId: '$Codex_Ent_Stratum_Genus_Name;', species: '$Codex_Ent_Stratum_07_Name;', name: 'Stratum Tectonicas' }]
    })
  })

  it('credits an analysis the game writes after you have left the system', () => {
    const s = createState()
    applyEvent(s, ev('FSDJump', { StarSystem: 'Al Mina', SystemAddress: 9, StarPos: [0, 0, 0] }))
    applyEvent(s, ev('FSSBodySignals', { SystemAddress: 9, BodyID: 11, BodyName: 'Al Mina 4', Signals: [{ Type: '$SAA_SignalType_Biological;', Count: 1 }] }))
    const scan = (ScanType: string) => applyEvent(s, ev('ScanOrganic', { ScanType, Genus: '$Codex_Ent_Stratum_Genus_Name;', Species: '$Codex_Ent_Stratum_07_Name;', Species_Localised: 'Stratum Tectonicas', SystemAddress: 9, Body: 11 }))
    scan('Log')
    scan('Sample')
    scan('Sample')
    expect(s.bioScan).toMatchObject({ system: 'Al Mina', samples: 3, analysed: false })
    applyEvent(s, ev('FSDJump', { StarSystem: 'LHS 2471', SystemAddress: 10, StarPos: [1, 0, 0] }))
    scan('Analyse')
    expect(s.bodies['Al Mina'][0].bio?.analysed.map((x) => x.name)).toEqual(['Stratum Tectonicas'])
    expect(s.bodies['LHS 2471']).toBeUndefined()
  })

  it('counts scans, maps and analysed samples per session', () => {
    const s = createState()
    applyEvent(s, ev('LoadGame', { Credits: 1 }))
    applyEvent(s, ev('FSDJump', { StarSystem: 'A', SystemAddress: 1, StarPos: [0, 0, 0] }))
    const scan = (BodyID: number, ScanType = 'Detailed') => applyEvent(s, ev('Scan', { ScanType, StarSystem: 'A', BodyID, PlanetClass: 'Icy body' }))
    scan(1)
    scan(1)
    scan(2, 'NavBeaconDetail')
    scan(3, 'AutoScan')
    applyEvent(s, ev('SAAScanComplete', { SystemAddress: 1, BodyID: 1, BodyName: 'A 1' }))
    applyEvent(s, ev('ScanOrganic', { ScanType: 'Log', Species: 'x', SystemAddress: 1, Body: 1 }))
    applyEvent(s, ev('ScanOrganic', { ScanType: 'Analyse', Species: 'x', SystemAddress: 1, Body: 1 }))
    expect([s.session.scans, s.session.mapped, s.session.samples]).toEqual([2, 1, 1])
    applyEvent(s, ev('Shutdown'))
    expect(s.sessions[0]).toMatchObject({ scans: 2, mapped: 1, samples: 1 })
  })

  it('keeps ended sessions as a history, newest first', () => {
    const s = createState()
    const at = (timestamp: string, event: string, rest: Record<string, unknown> = {}) => applyEvent(s, { timestamp, event, ...rest })
    at('2026-12-10T18:00:00Z', 'LoadGame', { Credits: 1000 })
    at('2026-12-10T18:10:00Z', 'FSDJump', { StarSystem: 'A', StarPos: [0, 0, 0], JumpDist: 12 })
    at('2026-12-10T20:00:00Z', 'Shutdown')
    expect(s.sessions).toHaveLength(1)
    expect(s.sessions[0]).toMatchObject({ start: '2026-12-10T18:00:00Z', end: '2026-12-10T20:00:00Z', jumps: 1, distance: 12, startCredits: 1000 })
    expect(s.sessions[0].endCredits).toBeUndefined()

    // The next login gives the credits the last session ended with.
    at('2026-12-11T17:00:00Z', 'LoadGame', { Credits: 5000 })
    expect(s.sessions[0].endCredits).toBe(5000)
    expect(s.session).toMatchObject({ start: '2026-12-11T17:00:00Z', jumps: 0 })

    // No Shutdown (a crash): the session ends at its last event when the next one starts.
    at('2026-12-11T17:30:00Z', 'FSDJump', { StarSystem: 'B', StarPos: [1, 0, 0], JumpDist: 5 })
    at('2026-12-11T19:00:00Z', 'LoadGame', { Credits: 7000 })
    expect(s.sessions.map((x) => [x.start, x.end, x.endCredits])).toEqual([
      ['2026-12-11T17:00:00Z', '2026-12-11T17:30:00Z', 7000],
      ['2026-12-10T18:00:00Z', '2026-12-10T20:00:00Z', 5000]
    ])
    // A crash, then the game starts again: the session ends at the old journal's last event, not at the next login.
    at('2026-12-11T19:40:00Z', 'FSDJump', { StarSystem: 'C', StarPos: [2, 0, 0], JumpDist: 5 })
    at('2026-12-11T21:00:00Z', 'Fileheader', { part: 1 })
    at('2026-12-11T21:00:30Z', 'Commander', { Name: 'X' })
    at('2026-12-11T21:00:30Z', 'LoadGame', { Credits: 8000 })
    expect(s.sessions[0]).toMatchObject({ start: '2026-12-11T19:00:00Z', end: '2026-12-11T19:40:00Z', endCredits: 8000 })
    // A second part of the same journal keeps the session going.
    at('2026-12-11T21:30:00Z', 'Fileheader', { part: 2 })
    expect(s.session.end).toBeUndefined()
    // Back to the main menu, then a login 30 minutes later: the session ended when you left, not at the next login.
    at('2026-12-11T22:00:00Z', 'Music', { MusicTrack: 'MainMenu' })
    at('2026-12-11T22:30:00Z', 'Commander', { Name: 'X' })
    at('2026-12-11T22:30:00Z', 'LoadGame', { Credits: 9000 })
    expect(s.sessions[0]).toMatchObject({ start: '2026-12-11T21:00:30Z', end: '2026-12-11T22:00:00Z', endCredits: 9000 })
    // A Shutdown with no login before it adds nothing, and the history doesn't follow the running session.
    at('2026-12-11T19:05:00Z', 'Shutdown')
    at('2026-12-11T19:06:00Z', 'Shutdown')
    expect(s.sessions).toHaveLength(5)
    s.session.jumps = 99
    expect(s.sessions[0].jumps).toBe(0)
  })

  describe('mining', () => {
    const start = () => {
      const s = createState()
      const at = (time: string, event: string, rest: Record<string, unknown> = {}) => applyEvent(s, ev(event, { timestamp: `2026-12-01T${time}Z`, ...rest }))
      const refine = (time: string, name = 'gold') => at(time, 'MiningRefined', { Type: `$${name}_name;`, Type_Localised: name })
      const ring = (time: string) => at(time, 'SupercruiseExit', { StarSystem: 'A', Body: 'A 1 A Ring', BodyID: 3, BodyType: 'PlanetaryRing' })
      const limpet = (time: string) => at(time, 'LaunchDrone', { Type: 'Collection' })
      at('10:00:00', 'LoadGame', { Credits: 1 })
      return { s, at, refine, ring, limpet }
    }

    it('counts time and limpets from the drop into a ring to the last refined tonne', () => {
      const { s, ring, limpet, refine } = start()
      ring('10:10:00')
      limpet('10:11:00')
      limpet('10:12:00')
      expect(s.session.mining).toBeUndefined()
      refine('10:20:00')
      expect(s.session.mining).toEqual({ refined: [{ name: 'gold', tonnes: 1 }], seconds: 600, limpets: 2 })
      limpet('10:25:00')
      refine('10:30:00', 'indite')
      refine('10:40:00')
      // Launched after the last tonne: it counts only if another one follows.
      limpet('10:50:00')
      expect(s.session.mining).toEqual({ refined: [{ name: 'gold', tonnes: 2 }, { name: 'indite', tonnes: 1 }], seconds: 1800, limpets: 3 })
      expect(miningTotals(s.session.mining!, {})).toMatchObject({ tonnes: 3, rate: 6 })
    })

    it('starts the clock at a login inside a ring', () => {
      const { s, at, refine } = start()
      at('10:01:00', 'Location', { StarSystem: 'A', StarPos: [0, 0, 0], Body: 'A 1 A Ring', BodyType: 'PlanetaryRing' })
      refine('10:06:00')
      expect(s.session.mining).toMatchObject({ seconds: 300, limpets: 0 })
    })

    it('leaves out limpets launched outside a ring', () => {
      const { s, at, ring, limpet, refine } = start()
      limpet('10:01:00')
      ring('10:10:00')
      limpet('10:11:00')
      at('10:15:00', 'SupercruiseExit', { StarSystem: 'A', Body: 'A', BodyType: 'Star' })
      limpet('10:16:00')
      ring('10:20:00')
      limpet('10:21:00')
      refine('10:22:00')
      expect(s.session.mining).toMatchObject({ seconds: 120, limpets: 1 })
    })

    it('leaves out the travel between ring visits, and a visit where nothing was refined', () => {
      const { s, at, ring, limpet, refine } = start()
      ring('10:10:00')
      refine('10:15:00')
      limpet('10:16:00')
      at('10:20:00', 'SupercruiseEntry', { StarSystem: 'A' })
      ring('10:30:00')
      limpet('10:31:00')
      at('10:40:00', 'SupercruiseEntry', { StarSystem: 'A' })
      ring('11:00:00')
      refine('11:01:00')
      expect(s.session.mining).toEqual({ refined: [{ name: 'gold', tonnes: 2 }], seconds: 360, limpets: 0 })
    })

    it('counts a tonne refined without a mark, with no time', () => {
      const { s, at, ring, refine } = start()
      refine('10:05:00')
      ring('10:10:00')
      // No BodyType: not known to be a ring, so the mark goes.
      at('10:12:00', 'Location', { StarSystem: 'A', StarPos: [0, 0, 0] })
      refine('10:20:00')
      expect(s.session.mining).toEqual({ refined: [{ name: 'gold', tonnes: 2 }], seconds: 0, limpets: 0 })
      expect(miningTotals(s.session.mining!, {}).rate).toBeUndefined()
      // No Type: nothing to count.
      at('10:21:00', 'MiningRefined')
      expect(miningTotals(s.session.mining!, {}).tonnes).toBe(2)
    })

    it('adds no time for an invalid or backwards timestamp', () => {
      const { s, ring, limpet, refine } = start()
      ring('10:10:00')
      limpet('10:11:00')
      refine('10:05:00')
      expect(s.session.mining).toMatchObject({ seconds: 0, limpets: 1 })
      refine('10:06:00')
      expect(s.session.mining!.seconds).toBe(60)
      for (const timestamp of ['not a time', undefined]) applyEvent(s, ev('MiningRefined', { Type: '$gold_name;', timestamp }))
      refine('10:08:00')
      expect(s.session.mining!.seconds).toBe(60)
      // The clock runs again from the first good timestamp.
      refine('10:09:00')
      expect(s.session.mining).toEqual({ refined: [{ name: 'gold', tonnes: 6 }], seconds: 120, limpets: 1 })
    })

    it('starts each session empty and leaves the finished one alone', () => {
      const { s, at, ring, refine } = start()
      ring('10:10:00')
      refine('10:20:00')
      at('10:30:00', 'Shutdown')
      const done = { refined: [{ name: 'gold', tonnes: 1 }], seconds: 600, limpets: 0 }
      // Even a tonne before the next login doesn't reach the finished session.
      refine('10:31:00')
      expect(s.sessions[0].mining).toEqual(done)
      at('11:00:00', 'LoadGame', { Credits: 1 })
      expect(s.session.mining).toBeUndefined()
      ring('11:10:00')
      refine('11:11:00')
      expect(s.session.mining).toEqual({ refined: [{ name: 'gold', tonnes: 1 }], seconds: 60, limpets: 0 })
      expect(s.sessions[0].mining).toEqual(done)
    })

    it('values the tonnes at the price you last sold for, also when you sell later', () => {
      const { s, at, refine } = start()
      refine('10:10:00', 'indite')
      refine('10:11:00')
      refine('10:12:00')
      const totals = () => miningTotals(s.session.mining!, s.sellPrices)
      expect(totals().worth).toBeUndefined()
      at('10:20:00', 'MarketSell', { Type: 'gold', Count: 2, SellPrice: 9000, TotalSale: 18000, AvgPricePaid: 0 })
      expect(totals().worth).toBe(18000)
      expect(totals().goods).toEqual([
        { name: 'gold', label: 'Gold', tonnes: 2, worth: 18000 },
        { name: 'indite', label: 'Indite', tonnes: 1, worth: undefined }
      ])
      at('10:30:00', 'MarketSell', { Type: 'gold', Count: 1, SellPrice: 10000, TotalSale: 10000, AvgPricePaid: 0 })
      expect(totals().worth).toBe(20000)
      // No usable price or commodity: the last price stays.
      for (const SellPrice of [undefined, null, 'x', NaN, -5]) at('10:40:00', 'MarketSell', { Type: 'gold', Count: 1, SellPrice })
      at('10:41:00', 'MarketSell', { Type: '', Count: 1, SellPrice: 7 })
      expect(s.sellPrices).toEqual({ gold: 10000 })
    })

    it('takes commodity names that match object keys', () => {
      const { s, at, refine } = start()
      for (const name of ['constructor', '__proto__', 'constructor']) refine('10:10:00', name)
      expect(miningTotals(s.session.mining!, s.sellPrices)).toMatchObject({ tonnes: 3, worth: undefined })
      for (const Type of ['constructor', '__proto__']) at('10:20:00', 'MarketSell', { Type, Count: 1, SellPrice: 5 })
      expect(miningTotals(s.session.mining!, s.sellPrices).goods[0]).toMatchObject({ name: 'constructor', tonnes: 2, worth: 10 })
      expect(Object.getPrototypeOf(s.sellPrices)).toBe(Object.prototype)
    })
  })

  it('loses everything unbanked when the ship is destroyed, but keeps what it learned', () => {
    const s = createState()
    applyEvent(s, ev('Bounty', { Rewards: [{ Faction: 'UPF', Reward: 1000 }], TotalReward: 1000 }))
    applyEvent(s, ev('Scan', { ScanType: 'AutoScan', StarSystem: 'A', BodyID: 0 }))
    applyEvent(s, ev('MultiSellExplorationData', { Discovered: [{ SystemName: 'A', NumBodies: 1 }], TotalEarnings: 5000 }))
    applyEvent(s, ev('Scan', { ScanType: 'AutoScan', StarSystem: 'B', BodyID: 0 }))
    applyEvent(s, ev('ScanOrganic', { ScanType: 'Analyse', Species: 'x', Species_Localised: 'X' }))
    applyEvent(s, ev('Died', { KillerName: 'Pirate' }))
    expect(s.unbanked.bounties).toEqual({})
    expect(s.unbanked.exploration).toEqual({})
    expect(s.unbanked.organic).toEqual([])
    expect(s.unbanked.explorationSold).toEqual({ systems: 1, credits: 5000 })
    expect(s.feed[1].text).toBe('Lost 1,000 cr in vouchers, data from 1 system, 1 organic sample')
  })

  it('tracks the wing you are in until you leave or log out', () => {
    const s = createState()
    applyEvent(s, ev('WingJoin', { Others: [] }))
    applyEvent(s, ev('WingAdd', { Name: 'Sub0' }))
    applyEvent(s, ev('WingAdd', { Name: 'Sub0' })) // repeated adds don't duplicate
    expect(s.wing?.members).toEqual(['Sub0'])
    applyEvent(s, ev('WingLeave'))
    expect(s.wing).toBeUndefined()
    applyEvent(s, ev('WingJoin', { Others: ['Sub0', 'Nova'] }))
    expect(s.wing?.members).toEqual(['Sub0', 'Nova'])
    applyEvent(s, ev('Shutdown'))
    expect(s.wing).toBeUndefined()
    applyEvent(s, ev('WingJoin', { Others: ['Sub0'] }))
    applyEvent(s, ev('LoadGame', { Commander: 'X', Credits: 1 }))
    expect(s.wing).toBeUndefined()
  })

  it('keeps one net worth point per UTC day, with the balance from the login before it', () => {
    const s = createState()
    const stats = (t: string, wealth: unknown) => ev('Statistics', { timestamp: t, Bank_Account: { Current_Wealth: wealth, Owned_Ship_Count: 2 } })
    applyEvent(s, ev('LoadGame', { timestamp: '2026-06-04T17:52:07Z', Commander: 'X', Credits: 1_000_000 }))
    applyEvent(s, stats('2026-06-04T17:52:11Z', 50_000_000))
    expect(s.wealth).toEqual([{ t: '2026-06-04T17:52:11Z', assets: 50_000_000, credits: 1_000_000 }])

    // A later login the same UTC day replaces that day's point.
    applyEvent(s, ev('LoadGame', { timestamp: '2026-06-04T23:10:00Z', Commander: 'X', Credits: 3_000_000 }))
    applyEvent(s, stats('2026-06-04T23:10:04Z', 52_000_000))
    expect(s.wealth).toEqual([{ t: '2026-06-04T23:10:04Z', assets: 52_000_000, credits: 3_000_000 }])

    // A new day adds one; dying and logging in again clear nothing.
    applyEvent(s, ev('Died', { timestamp: '2026-06-05T00:20:00Z' }))
    applyEvent(s, ev('LoadGame', { timestamp: '2026-06-05T00:30:00Z', Commander: 'X', Credits: 2_500_000 }))
    applyEvent(s, stats('2026-06-05T00:30:04Z', 51_000_000))
    expect(s.wealth.map((p) => [p.t.slice(0, 10), p.assets, p.credits])).toEqual([
      ['2026-06-04', 52_000_000, 3_000_000],
      ['2026-06-05', 51_000_000, 2_500_000]
    ])
  })

  it('adds no net worth point without a numeric Current_Wealth or a known balance', () => {
    const s = createState()
    // No LoadGame yet: the balance is unknown.
    applyEvent(s, ev('Statistics', { Bank_Account: { Current_Wealth: 50_000_000 } }))
    expect(s.wealth).toEqual([])
    applyEvent(s, ev('LoadGame', { Commander: 'X', Credits: 1_000_000 }))
    applyEvent(s, ev('Statistics', { Combat: { Bounties_Claimed: 3 } }))
    applyEvent(s, ev('Statistics', { Bank_Account: {} }))
    applyEvent(s, ev('Statistics', { Bank_Account: { Current_Wealth: '50000000' } }))
    applyEvent(s, ev('Statistics', { timestamp: 'bad', Bank_Account: { Current_Wealth: 1 } }))
    applyEvent(s, ev('Statistics', { Bank_Account: { Current_Wealth: null } }))
    expect(s.wealth).toEqual([])
    // The other statistics are still kept.
    expect(s.statistics?.Bank_Account).toEqual({ Current_Wealth: null })
  })

  it('names modules and blueprints', () => {
    expect(moduleName('hpt_railgun_fixed_medium')).toBe('Rail Gun (fixed, medium)')
    expect(moduleName('$int_hyperdrive_size5_class5_name;')).toBe('5A Frame Shift Drive')
    expect(moduleName('ferdelance_armour_grade1')).toBe('Lightweight Alloy')
    expect(blueprintName('FSD_Shielded')).toBe('Shielded')
    expect(blueprintName('Weapon_Unknown_Thing')).toBe('Unknown Thing')
    // Not hand-kept: the blueprint table's name, then a guess.
    expect(blueprintName('Misc_LightWeight')).toBe('Lightweight')
    expect(blueprintName('FuelScoop_Efficiency')).toBe('Scoop Rate Enhanced')
    expect(blueprintName('constructor')).toBe('Constructor')
  })

  it('names rare goods, Powerplay data and Thargoid materials from Almanac-Core, and keeps EDCD names where they differ', () => {
    expect(commodityName('XiheCompanions')).toBe('Xihe Biomorphic Companions')
    expect(isRareCommodity('xihecompanions')).toBe(true)
    expect(isRareCommodity('gold')).toBe(false)
    expect(microName('powerresearchdata')).toBe('Power Research Data')
    expect(materialInfo('tg_abrasion01')).toEqual({ name: 'Heat Exposure Specimen', type: 'Manufactured', grade: 5 })
    expect(materialInfo('guardian_moduleblueprint')?.name).toBe('Guardian Module Blueprint Segment')
    // Journal symbols are untrusted: none of them reaches Object.prototype.
    expect(commodityName('constructor')).toBe('Constructor')
    expect(isRareCommodity('__proto__')).toBe(false)
    expect(materialInfo('toString')).toBeUndefined()
  })

  it('marks a rare good in cargo by its journal symbol', () => {
    const s = createState()
    applyCargoFile(s, { timestamp: '2026-12-01T10:00:00Z', event: 'Cargo', Vessel: 'Ship', Count: 4, Inventory: [{ Name: 'xihecompanions', Count: 4, Stolen: 0 }] })
    expect(s.cargo.items[0]).toMatchObject({ name: 'xihecompanions', label: 'Xihe Biomorphic Companions', count: 4 })
    expect(isRareCommodity(s.cargo.items[0].name)).toBe(true)
  })

  it('sorts both journal file name formats', () => {
    expect(journalKey('Journal.2026-11-30T182303.01.log')).toBe('2026-11-30T182303.01')
    expect(journalKey('Journal.211130182303.01.log')).toBe('2021-11-30T182303.01')
    expect(journalKey('Status.json')).toBe('')
  })
})

const REAL = process.env.ED_JOURNAL_DIR ?? '/mnt/user-data/uploads/Elite Dangerous'

describe.skipIf(!existsSync(REAL))('real journals', () => {
  it('replays the whole folder', async () => {
    const svc = new JournalService(REAL)
    await svc.start()
    svc.stop()
    const s = svc.state
    expect(svc.error).toBeUndefined()
    expect(s.commander.name).toBeTruthy()
    expect(Object.keys(s.ships).length).toBeGreaterThan(0)
    console.log(JSON.stringify({
      cmdr: s.commander, current: s.currentShipId,
      ships: Object.values(s.ships).map((x) => [x.id, x.type, x.station ?? x.system, x.modules.length]),
      ranks: s.ranks, materials: Object.fromEntries(Object.entries(s.materials).map(([k, v]) => [k, Object.values(v).reduce((a, b) => a + b, 0)])),
      cargo: s.cargo, locker: s.locker.consumables.length, stored: s.storedModules.length, systems: Object.keys(s.systems).length,
      location: s.location, feed: s.feed.slice(0, 5), session: s.session, events: s.eventsProcessed,
      missions: Object.values(s.missions).map((m) => [m.id, m.name, m.state, m.system, m.expiry]),
      wing: s.wing,
      wealth: { points: s.wealth.length, first: s.wealth[0], last: s.wealth.at(-1) },
      unbanked: { ...unbankedTotals(s.unbanked), bounties: s.unbanked.bounties, bonds: s.unbanked.bonds, systems: Object.keys(s.unbanked.exploration) }
    }, null, 1))
  })

  it('picks up lines appended while running', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'edc-'))
    await cp(REAL, dir, { recursive: true })
    const svc = new JournalService(dir, { journal: 60_000, files: 60_000 })
    await svc.start()
    const before = svc.state.session.jumps
    const newest = join(dir, 'Journal.2099-01-01T000000.01.log')
    await writeFile(newest, JSON.stringify({ timestamp: '2099-01-01T00:00:00Z', event: 'Fileheader', part: 1 }) + '\r\n')
    await svc.tick()
    await appendFile(newest, JSON.stringify({ timestamp: '2099-01-01T00:01:00Z', event: 'FSDJump', StarSystem: 'Sol', StarPos: [0, 0, 0], JumpDist: 7.5 }) + '\r\n')
    await svc.tick()
    expect(svc.state.location.system).toBe('Sol')
    expect(svc.state.session.jumps).toBe(before + 1)
    svc.stop()
  })
})
