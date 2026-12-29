import type {
  Body, BodyBio, Build, CommanderState, FeedItem, Unbanked, InvItem, Locker, MaterialType, Mission, MissionState, ModuleEng, RouteHop, Ship, Station, ShipModule, StoredModule, Vec3
} from '../../shared/types'
import { MATERIAL_CAP, cleanSymbol, commodityName, materialInfo, microName, moduleName, shipName } from '../../shared/names'
import { rankName, RANK_LABELS } from '../../shared/ranks'

// Journal events are loosely typed JSON; read fields defensively.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type JEvent = Record<string, any> & { event: string; timestamp: string }

const FEED_MAX = 80
const RECENT_JUMPS = 60
const SESSIONS_MAX = 500

const emptyLocker = (): Locker => ({ items: [], components: [], consumables: [], data: [] })

export function createState(): CommanderState {
  return {
    commander: {},
    gameRunning: false,
    ranks: {},
    reputation: {},
    location: { docked: false, supercruise: false, onFoot: false },
    ships: {},
    soldShips: [],
    storedModules: [],
    engineers: {},
    missions: {},
    stations: {},
    builds: {},
    unbanked: emptyUnbanked(),
    sellPrices: {},
    materials: { Raw: {}, Manufactured: {}, Encoded: {} },
    materialLabels: {},
    cargo: { items: [], count: 0 },
    locker: emptyLocker(),
    backpack: emptyLocker(),
    navRoute: [],
    wealth: [],
    systems: {},
    bodies: {},
    recentJumps: [],
    feed: [],
    session: newSession(),
    sessions: [],
    eventsProcessed: 0
  }
}

const emptyUnbanked = (): Unbanked => ({ bounties: {}, bonds: {}, exploration: {}, organic: [], explorationSold: { systems: 0, credits: 0 }, organicPrices: {} })

const factionName = (o: JEvent | undefined, key = 'Faction'): string => str(o?.[`${key}_Localised`]) ?? str(o?.[key]) ?? 'Unknown faction'

function addVoucher(r: Record<string, number>, faction: string, v: unknown) {
  if (typeof v === 'number' && v > 0) r[faction] = (r[faction] ?? 0) + v
}

/** Vouchers are redeemed per faction, all at once; an empty faction name redeems the lot. */
function redeem(r: Record<string, number>, factions: string[]) {
  for (const f of factions) {
    if (!f) {
      for (const k of Object.keys(r)) delete r[k]
      return
    }
    delete r[f]
  }
}

function recordScan(s: CommanderState, e: JEvent) {
  // Nav beacon data is already public and isn't sold.
  if (e.ScanType === 'NavBeaconDetail') return
  const sys = str(e.StarSystem)
  if (!sys || typeof e.BodyID !== 'number') return
  const x = (s.unbanked.exploration[sys] ??= { bodies: [], firstDiscoveries: 0, since: e.timestamp })
  if (x.bodies.includes(e.BodyID)) return
  x.bodies.push(e.BodyID)
  if (e.WasDiscovered === false) x.firstDiscoveries++
  s.session.scans++
}

function body(s: CommanderState, sys: string, id: number, name: unknown): Body {
  const list = (s.bodies[sys] ??= [])
  let b = list.find((x) => x.id === id)
  if (!b) list.push((b = { id, name: str(name) ?? `Body ${id}` }))
  return b
}

function recordBody(s: CommanderState, e: JEvent) {
  // Nav beacon data isn't your own scan. Belt clusters have no class and only add clutter.
  const sys = str(e.StarSystem)
  if (e.ScanType === 'NavBeaconDetail' || !sys || typeof e.BodyID !== 'number' || !(e.PlanetClass || e.StarType)) return
  const b = body(s, sys, e.BodyID, e.BodyName)
  b.kind = str(e.PlanetClass) ?? str(e.StarType) ?? b.kind
  if (e.StarType) b.star = true
  if (typeof e.DistanceFromArrivalLS === 'number') b.distanceLs = e.DistanceFromArrivalLS
  if (e.Landable) b.landable = true
  if (e.TerraformState === 'Terraformable') b.terraformable = true
  // A rescan after selling says WasDiscovered: true, so keep the first answer.
  if (e.WasDiscovered === false) b.firstDiscovered = true
}

/** A body in the system you're in, for events that give only SystemAddress and BodyID. */
function bodyHere(s: CommanderState, e: JEvent, id: unknown, name?: unknown): Body | undefined {
  const L = s.location
  if (!L.system || e.SystemAddress == null || e.SystemAddress !== L.systemAddress || typeof id !== 'number') return undefined
  return body(s, L.system, id, name)
}

/** Biological signal count, and genera when the event lists them (FSSBodySignals, SAASignalsFound). */
function recordBioSignals(s: CommanderState, e: JEvent) {
  const signals: JEvent[] = Array.isArray(e.Signals) ? e.Signals : []
  const count = signals.find((x) => x?.Type === '$SAA_SignalType_Biological;')?.Count
  const genera: JEvent[] = Array.isArray(e.Genuses) ? e.Genuses : []
  if (typeof count !== 'number' || count <= 0) return
  const b = bodyHere(s, e, e.BodyID, e.BodyName)
  if (!b) return
  const bio: BodyBio = (b.bio ??= { analysed: [] })
  bio.signals = count
  if (genera.length) bio.genera = genera.map((g) => ({ id: String(g.Genus ?? ''), name: str(g.Genus_Localised) ?? 'Unknown genus' }))
}

/** Sample progress on the organism you're scanning. Log starts a new one; Sample and Analyse continue it. */
function recordBioScan(s: CommanderState, e: JEvent) {
  const species = str(e.Species)
  if (!species) return
  const name = str(e.Species_Localised) ?? str(e.Genus_Localised) ?? 'Unknown species'
  let b = s.bioScan
  if (e.ScanType === 'Log' || !b || b.analysed || b.species !== species || b.bodyId !== e.Body || b.systemAddress !== e.SystemAddress) {
    const L = s.location
    const here = L.systemAddress != null && L.systemAddress === e.SystemAddress
    const known = here && L.system && typeof e.Body === 'number' ? s.bodies[L.system]?.find((x) => x.id === e.Body)?.name : undefined
    // A Sample with no Log before it (a journal that starts mid-scan) is at least the second.
    b = s.bioScan = {
      species, name, genus: str(e.Genus_Localised), genusId: str(e.Genus), systemAddress: e.SystemAddress, system: here ? L.system : undefined, bodyId: e.Body,
      body: known ?? (here ? L.body : undefined), samples: e.ScanType === 'Sample' ? 2 : 1, points: [], analysed: false, at: e.timestamp
    }
  } else if (e.ScanType === 'Sample') {
    b.samples = Math.min(3, b.samples + 1)
  }
  b.at = e.timestamp
  // Status.json is only read after the start-up replay, so replayed samples get no position.
  // A Status.json written well after the sample isn't where it was taken either.
  const st = s.status
  if (e.ScanType !== 'Analyse' && st?.latitude != null && st.longitude != null && Date.parse(st.timestamp) <= Date.parse(e.timestamp) + 5_000) {
    b.points ??= []
    b.points.push({ lat: st.latitude, lon: st.longitude })
    b.body ??= st.bodyName
  }
  if (e.ScanType === 'Analyse') {
    // You may have left the system by now: then the body is where the first sample was taken.
    const where = bodyHere(s, e, e.Body) ?? (b.system && typeof e.Body === 'number' ? body(s, b.system, e.Body, b.body) : undefined)
    if (where) {
      const bio = (where.bio ??= { analysed: [] })
      if (!bio.analysed.some((x) => x.species === species)) bio.analysed.push({ genusId: str(e.Genus), species, name })
    }
    b.samples = 3
    b.analysed = true
    feed(s, e, 'info', `Analysed ${name}`)
  }
}

/** Dropping into a planetary ring starts a mining mark; arriving anywhere else clears it. */
function markRing(s: CommanderState, e: JEvent) {
  s.miningMark = e.BodyType === 'PlanetaryRing' ? { at: e.timestamp, limpets: 0 } : undefined
}

/** One refined tonne. The time and limpets since the mark count only now, so a ring visit without a tonne adds nothing. */
function recordRefined(s: CommanderState, e: JEvent) {
  const type = str(e.Type)
  if (!type) return
  // MiningRefined says "$indite_name;", MarketSell says "indite".
  const name = cleanSymbol(type)
  const m = (s.session.mining ??= { refined: [], seconds: 0, limpets: 0 })
  const g = m.refined.find((x) => x.name === name)
  if (g) g.tonnes++
  else m.refined.push({ name, tonnes: 1 })
  const mark = s.miningMark
  if (!mark) return
  const sec = (Date.parse(e.timestamp) - Date.parse(mark.at)) / 1000
  // False for a backwards timestamp, and for NaN from an invalid one.
  if (sec > 0) m.seconds += sec
  m.limpets += mark.limpets
  s.miningMark = { at: e.timestamp, limpets: 0 }
}

function sellExploration(s: CommanderState, systems: string[], credits: number) {
  const u = s.unbanked
  for (const n of systems) delete u.exploration[n]
  if (systems.length && credits > 0) {
    u.explorationSold.systems += systems.length
    u.explorationSold.credits += credits
  }
}

/** Moves the running session into the history; a session that already ended is left alone. */
function endSession(s: CommanderState, end: string | undefined) {
  const ss = s.session
  if (!ss.start || ss.end) return
  ss.end = end ?? ss.start
  s.sessions.unshift(structuredClone(ss))
  if (s.sessions.length > SESSIONS_MAX) s.sessions.length = SESSIONS_MAX
}

function newSession(start?: string, credits?: number): CommanderState['session'] {
  return { start, startCredits: credits, jumps: 0, distance: 0, bounties: 0, bonds: 0, missions: 0, missionRewards: 0, exploration: 0, organic: 0, trade: 0, materials: 0, merits: 0, scans: 0, mapped: 0, samples: 0 }
}

const cr = (n: number) => `${Math.round(n).toLocaleString('en-GB')} cr`

function feed(s: CommanderState, e: JEvent, kind: FeedItem['kind'], text: string) {
  s.feed.unshift({ t: e.timestamp, kind, text })
  if (s.feed.length > FEED_MAX) s.feed.length = FEED_MAX
}

function normType(cat: unknown): MaterialType | undefined {
  const c = String(cat ?? '').toLowerCase()
  if (c.includes('raw')) return 'Raw'
  if (c.includes('manufactured')) return 'Manufactured'
  if (c.includes('encoded')) return 'Encoded'
  return undefined
}

function addMaterial(s: CommanderState, name: string, delta: number, cat?: unknown, label?: string) {
  if (!name) return
  const key = name.toLowerCase()
  const info = materialInfo(key)
  let type = info?.type ?? normType(cat)
  if (!type) type = (Object.keys(s.materials) as MaterialType[]).find((t) => key in s.materials[t])
  if (!type) return
  if (label) s.materialLabels[key] = label
  const cap = MATERIAL_CAP[info?.grade ?? 0] ?? Infinity
  const next = Math.max(0, Math.min(cap, (s.materials[type][key] ?? 0) + delta))
  if (next === 0) delete s.materials[type][key]
  else s.materials[type][key] = next
}

/** "Mission_Assassinate_Planetary_Expansion_name" -> "Assassinate Planetary Expansion" */
export function missionKindName(sym: unknown): string {
  return String(sym ?? '').replace(/^Mission_/i, '').replace(/_name$/i, '').replace(/_/g, ' ').trim() || 'Mission'
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined)
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function acceptMission(s: CommanderState, e: JEvent) {
  if (e.MissionID == null) return
  const m: Mission = {
    id: e.MissionID,
    name: str(e.LocalisedName) ?? missionKindName(e.Name),
    kind: String(e.Name ?? ''),
    state: 'active',
    faction: str(e.Faction),
    system: str(e.DestinationSystem),
    station: str(e.DestinationStation),
    reward: typeof e.Reward === 'number' ? e.Reward : undefined,
    expiry: str(e.Expiry),
    acceptedAt: e.timestamp,
    wing: e.Wing || undefined
  }
  if (typeof e.PassengerCount === 'number') {
    m.passengers = { count: e.PassengerCount, type: str(e.PassengerType), vip: e.PassengerVIPs || undefined, wanted: e.PassengerWanted || undefined }
  }
  if (e.Commodity && typeof e.Count === 'number') {
    m.cargo = { commodity: str(e.Commodity_Localised) ?? commodityName(e.Commodity), count: e.Count }
  }
  if (typeof e.KillCount === 'number' || e.Target || e.TargetType) {
    m.kills = { count: e.KillCount, target: str(e.Target_Localised) ?? str(e.Target), targetType: str(e.TargetType_Localised), faction: str(e.TargetFaction) }
  }
  s.missions[String(m.id)] = m
}

/** The login `Missions` event lists every mission the game still holds; anything else is gone. */
function applyMissionsSnapshot(s: CommanderState, e: JEvent) {
  const seen = new Set<string>()
  const lists: [string, MissionState][] = [['Active', 'active'], ['Complete', 'complete'], ['Failed', 'failed']]
  for (const [key, state] of lists) {
    for (const x of Array.isArray(e[key]) ? e[key] : []) {
      if (x?.MissionID == null) continue
      const k = String(x.MissionID)
      seen.add(k)
      const m = (s.missions[k] ??= { id: x.MissionID, name: missionKindName(x.Name), kind: String(x.Name ?? ''), state })
      m.state = state === 'active' && m.redirected ? 'complete' : state
      if (typeof x.Expires === 'number') {
        // Expires is seconds left; 0 means it has run out.
        if (x.Expires > 0) m.expiry = new Date(Date.parse(e.timestamp) + x.Expires * 1000).toISOString()
        else if (!m.expiry || Date.parse(m.expiry) > Date.parse(e.timestamp)) m.expiry = e.timestamp
      }
      if (x.PassengerMission && !m.passengers) m.passengers = { count: 0 }
    }
  }
  for (const k of Object.keys(s.missions)) if (!seen.has(k)) delete s.missions[k]
}

function largestPad(p: unknown): Station['pad'] {
  if (!p || typeof p !== 'object') return undefined
  const pads = p as Record<string, unknown>
  const n = (k: string) => typeof pads[k] === 'number' && (pads[k] as number) > 0
  return n('Large') ? 'L' : n('Medium') ? 'M' : n('Small') ? 'S' : undefined
}

// ---- colonisation ----
// Shapes from jixxed/ed-journal-schemas and kayahr/ed-journal; not checked against real journals yet.

const tonnes = (v: unknown): number => (typeof v === 'number' && v > 0 ? Math.round(v) : 0)

function build(s: CommanderState, e: JEvent): Build | undefined {
  if (typeof e.MarketID !== 'number') return undefined
  return (s.builds[String(e.MarketID)] ??= { marketId: e.MarketID, progress: 0, complete: false, failed: false, goods: [], contributed: {}, firstSeen: e.timestamp, updatedAt: e.timestamp })
}

/** The depot's snapshot, written every 15 s while you're docked there: it replaces what the build needs. */
function recordDepot(s: CommanderState, e: JEvent) {
  const b = build(s, e)
  if (!b) return
  if (typeof e.ConstructionProgress === 'number') b.progress = Math.min(1, Math.max(0, e.ConstructionProgress))
  b.complete = e.ConstructionComplete === true
  b.failed = e.ConstructionFailed === true
  if (Array.isArray(e.ResourcesRequired)) {
    b.goods = e.ResourcesRequired.filter((r: JEvent) => typeof r?.Name === 'string').map((r: JEvent) => {
      // Names come as "$aluminium_name;" or "$Aluminium_name;"; Cargo.json says "aluminium".
      const name = cleanSymbol(r.Name)
      const required = tonnes(r.RequiredAmount)
      return { name, label: commodityName(name, str(r.Name_Localised)), required, provided: Math.min(required, tonnes(r.ProvidedAmount)) }
    })
  }
  b.updatedAt = e.timestamp
}

/** Your delivery. The next depot snapshot overwrites the totals; until then they move by what you delivered. */
function recordContribution(s: CommanderState, e: JEvent) {
  const b = build(s, e)
  if (!b) return
  const done: string[] = []
  for (const c of Array.isArray(e.Contributions) ? e.Contributions : []) {
    const amount = tonnes(c?.Amount)
    if (!amount || typeof c?.Name !== 'string') continue
    const name = cleanSymbol(c.Name)
    b.contributed[name] = (b.contributed[name] ?? 0) + amount
    const g = b.goods.find((x) => x.name === name)
    if (g) g.provided = Math.min(g.required, g.provided + amount)
    done.push(`${amount} t ${g?.label ?? commodityName(name, str(c.Name_Localised))}`)
  }
  b.updatedAt = e.timestamp
  if (done.length) feed(s, e, 'info', `Delivered ${done.join(', ')} to ${s.stations[String(b.marketId)]?.name ?? 'a construction site'}`)
}

function recordDock(s: CommanderState, e: JEvent) {
  if (typeof e.MarketID !== 'number') return
  const k = String(e.MarketID)
  const prev = s.stations[k]
  const name = str(e.StationName_Localised) ?? str(e.StationName) ?? prev?.name ?? `Market ${k}`
  s.stations[k] = {
    marketId: e.MarketID,
    name,
    type: str(e.StationType) ?? prev?.type,
    system: str(e.StarSystem) ?? prev?.system,
    faction: str(e.StationFaction?.Name) ?? prev?.faction,
    economy: str(e.StationEconomy_Localised) ?? prev?.economy,
    government: str(e.StationGovernment_Localised) ?? prev?.government,
    allegiance: str(e.StationAllegiance) ?? prev?.allegiance,
    services: Array.isArray(e.StationServices) ? e.StationServices.filter((x: unknown): x is string => typeof x === 'string') : prev?.services ?? [],
    distanceLs: typeof e.DistFromStarLS === 'number' ? e.DistFromStarLS : prev?.distanceLs,
    pad: largestPad(e.LandingPads) ?? prev?.pad,
    firstDocked: prev?.firstDocked ?? e.timestamp,
    lastDocked: e.timestamp,
    docks: (prev?.docks ?? 0) + 1
  }
}

function readEng(raw: JEvent | undefined): ModuleEng | undefined {
  if (!raw) return undefined
  return {
    blueprint: raw.BlueprintName,
    level: raw.Level ?? 0,
    quality: raw.Quality ?? 0,
    engineer: raw.Engineer,
    experimental: raw.ExperimentalEffect_Localised ?? raw.ExperimentalEffect,
    experimentalSymbol: raw.ExperimentalEffect,
    modifiers: (raw.Modifiers ?? [])
      .filter((m: JEvent) => typeof m.Value === 'number')
      .map((m: JEvent) => ({ label: m.Label, value: m.Value, original: m.OriginalValue, lessIsGood: !!m.LessIsGood }))
  }
}

function ship(s: CommanderState, id: number, type?: string): Ship {
  const k = String(id)
  if (!s.ships[k]) s.ships[k] = { id, type: type ?? 'unknown', name: '', ident: '', modules: [] }
  if (type && s.ships[k].type === 'unknown') s.ships[k].type = type
  return s.ships[k]
}

function placeAtCurrentStation(s: CommanderState, sh: Ship) {
  sh.system = s.location.system
  sh.station = s.location.station
  sh.marketId = s.location.marketId
  sh.inTransit = false
  sh.arrivesAt = undefined
}

function inv(list: JEvent[] | undefined, namer: (sym: string, loc?: string) => string): InvItem[] {
  return (list ?? []).map((i) => ({
    name: String(i.Name).toLowerCase(),
    label: namer(String(i.Name), i.Name_Localised),
    count: i.Count ?? 0,
    stolen: i.Stolen || undefined,
    mission: i.MissionID ? true : undefined
  }))
}

function setLocationFromSystem(s: CommanderState, e: JEvent) {
  const L = s.location
  L.system = e.StarSystem ?? L.system
  L.systemAddress = e.SystemAddress ?? L.systemAddress
  if (Array.isArray(e.StarPos)) L.starPos = e.StarPos as Vec3
  L.body = e.Body
  L.bodyType = e.BodyType
  L.allegiance = e.SystemAllegiance
  L.economy = e.SystemEconomy_Localised
  L.government = e.SystemGovernment_Localised
  L.security = e.SystemSecurity_Localised
  L.population = e.Population
  L.controllingPower = e.ControllingPower
  L.powerplayState = e.PowerplayState
  L.faction = e.SystemFaction?.Name
}

function visit(s: CommanderState, e: JEvent, count: boolean) {
  if (!e.StarSystem || !Array.isArray(e.StarPos)) return
  const p = e.StarPos as Vec3
  const cur = s.systems[e.StarSystem]
  s.systems[e.StarSystem] = [p[0], p[1], p[2], (cur?.[3] ?? 0) + (count ? 1 : 0)]
  if (count) {
    s.recentJumps.push(e.StarSystem)
    if (s.recentJumps.length > RECENT_JUMPS) s.recentJumps.shift()
  }
}

export function applyEvent(s: CommanderState, e: JEvent): void {
  if (!e || typeof e.event !== 'string') return
  s.eventsProcessed++
  const before = s.lastEventAt
  s.lastEventAt = e.timestamp
  const L = s.location
  // Only travel events carry Taxi. On foot it says false even when your ship is still elsewhere.
  if (e.Taxi === true) L.taxi = true
  else if (e.Taxi === false && !e.OnFoot) L.taxi = false

  switch (e.event) {
    case 'Fileheader':
      // A new game start with no Shutdown before it (a crash): the open session ended at the last event of the old journal.
      // Part 2 and on continue the same session in a new file.
      if (e.part == null || e.part === 1) endSession(s, before)
      s.gameRunning = true
      s.commander.gameVersion = e.gameversion
      s.commander.build = e.build
      break
    case 'Shutdown':
      s.gameRunning = false
      endSession(s, e.timestamp)
      s.wing = undefined
      feed(s, e, 'info', 'Game closed')
      break
    case 'Commander':
      // The first event of a login. Back from the main menu, the last session ended at the event before this one, not now.
      endSession(s, before)
      s.commander.name = e.Name
      s.commander.fid = e.FID
      break
    case 'LoadGame':
      s.gameRunning = true
      Object.assign(s.commander, {
        name: e.Commander, fid: e.FID, credits: e.Credits, loan: e.Loan, gameMode: e.GameMode,
        group: e.Group, odyssey: e.Odyssey, horizons: e.Horizons
      })
      if (e.ShipID != null) {
        s.currentShipId = e.ShipID
        const sh = ship(s, e.ShipID, e.Ship)
        if (e.ShipName != null) sh.name = String(e.ShipName).trim()
        if (e.ShipIdent != null) sh.ident = String(e.ShipIdent).trim()
      }
      // Normally Shutdown, Fileheader or Commander already ended the last session; this is the fallback.
      endSession(s, before)
      if (s.sessions[0] && s.sessions[0].endCredits == null && typeof e.Credits === 'number') s.sessions[0].endCredits = e.Credits
      s.session = newSession(e.timestamp, e.Credits)
      s.wing = undefined
      feed(s, e, 'info', `Logged in${e.GameMode ? ` (${e.GameMode})` : ''}`)
      break

    case 'Rank':
    case 'Progress':
      for (const [k, v] of Object.entries(e)) {
        if (k === 'event' || k === 'timestamp' || typeof v !== 'number') continue
        const r = (s.ranks[k] ??= { rank: 0, progress: 0 })
        if (e.event === 'Rank') r.rank = v
        else r.progress = v
      }
      break
    case 'Promotion':
      for (const [k, v] of Object.entries(e)) {
        if (k === 'event' || k === 'timestamp' || typeof v !== 'number') continue
        s.ranks[k] = { rank: v, progress: 0 }
        feed(s, e, 'alert', `Promoted: ${RANK_LABELS[k] ?? k} ${rankName(k, v)}`)
      }
      break
    case 'Reputation':
      for (const k of ['Federation', 'Empire', 'Alliance', 'Independent']) if (typeof e[k] === 'number') s.reputation[k] = e[k]
      break
    case 'Statistics': {
      const { event: _ev, timestamp: _t, ...rest } = e
      s.statistics = rest
      // One point per UTC day: a later login that day replaces it. Credits are the LoadGame balance just before.
      const assets: unknown = e.Bank_Account?.Current_Wealth
      const cr: unknown = s.commander.credits
      if (finite(assets) && finite(cr) && typeof e.timestamp === 'string' && finite(Date.parse(e.timestamp))) {
        const point = { t: e.timestamp, assets, credits: cr }
        const last = s.wealth.length - 1
        if (last >= 0 && s.wealth[last].t.slice(0, 10) === e.timestamp.slice(0, 10)) s.wealth[last] = point
        else s.wealth.push(point)
      }
      break
    }

    case 'Powerplay':
      s.powerplay = { ...s.powerplay, power: e.Power, rank: e.Rank ?? 0, merits: e.Merits ?? 0, timePledged: e.TimePledged }
      break
    case 'PowerplayJoin':
      s.powerplay = { power: e.Power, rank: 0, merits: 0, joined: e.timestamp }
      feed(s, e, 'alert', `Pledged to ${e.Power}`)
      break
    case 'PowerplayLeave':
      s.powerplay = undefined
      feed(s, e, 'alert', `Left ${e.Power}`)
      break
    case 'PowerplayRank':
      if (s.powerplay) s.powerplay.rank = e.Rank
      break
    case 'PowerplayMerits':
      if (s.powerplay) s.powerplay.merits = e.TotalMerits ?? s.powerplay.merits
      s.session.merits += e.MeritsGained ?? 0
      break

    // ---- location ----
    case 'Location':
      setLocationFromSystem(s, e)
      L.docked = !!e.Docked
      L.station = e.Docked ? e.StationName : undefined
      L.stationType = e.Docked ? e.StationType : undefined
      L.marketId = e.Docked ? e.MarketID : undefined
      L.supercruise = false
      if (e.Docked && e.StationFaction?.Name) L.faction = e.StationFaction.Name
      visit(s, e, false)
      markRing(s, e)
      break
    case 'FSDJump':
    case 'CarrierJump':
      setLocationFromSystem(s, e)
      L.docked = !!e.Docked
      L.station = e.Docked ? e.StationName : undefined
      L.stationType = e.Docked ? e.StationType : undefined
      L.marketId = e.Docked ? e.MarketID : undefined
      L.supercruise = e.event === 'FSDJump'
      visit(s, e, true)
      s.session.jumps++
      s.session.distance += e.JumpDist ?? 0
      {
        const idx = s.navRoute.findIndex((h) => h.system === e.StarSystem)
        if (idx >= 0) s.navRoute = s.navRoute.slice(idx + 1)
      }
      feed(s, e, 'travel', `Jumped to ${e.StarSystem}${e.JumpDist ? ` (${e.JumpDist.toFixed(2)} LY)` : ''}`)
      break
    case 'Docked':
      L.docked = true
      L.supercruise = false
      L.system = e.StarSystem ?? L.system
      L.station = e.StationName
      L.stationType = e.StationType
      L.marketId = e.MarketID
      recordDock(s, e)
      feed(s, e, 'travel', `Docked at ${e.StationName}`)
      break
    case 'Undocked':
      L.docked = false
      L.station = undefined
      L.stationType = undefined
      L.marketId = undefined
      feed(s, e, 'travel', `Undocked from ${e.StationName}`)
      break
    case 'SupercruiseEntry':
      L.supercruise = true
      L.docked = false
      L.station = undefined
      break
    case 'SupercruiseExit':
      L.supercruise = false
      L.body = e.Body
      L.bodyType = e.BodyType
      markRing(s, e)
      break
    case 'ApproachBody':
      L.body = e.Body
      L.bodyType = 'Planet'
      break
    case 'LeaveBody':
      L.body = undefined
      break
    case 'Touchdown':
      if (str(e.StarSystem) && typeof e.BodyID === 'number') body(s, e.StarSystem, e.BodyID, e.Body).landed = true
      feed(s, e, 'travel', `Touched down${e.Body ? ` on ${e.Body}` : ''}`)
      break
    case 'Disembark':
      L.onFoot = true
      break
    case 'Embark':
      L.onFoot = false
      break
    case 'NavRouteClear':
      s.navRoute = []
      break

    // ---- ships ----
    case 'Loadout': {
      const sh = ship(s, e.ShipID, e.Ship)
      sh.type = e.Ship
      sh.name = (e.ShipName ?? sh.name).trim()
      sh.ident = (e.ShipIdent ?? sh.ident).trim()
      sh.hullValue = e.HullValue
      sh.modulesValue = e.ModulesValue
      sh.rebuy = e.Rebuy
      sh.maxJump = e.MaxJumpRange
      sh.cargoCap = e.CargoCapacity
      sh.fuelMain = e.FuelCapacity?.Main
      sh.fuelReserve = e.FuelCapacity?.Reserve
      sh.unladenMass = e.UnladenMass
      sh.hullHealth = e.HullHealth
      sh.hot = !!e.Hot
      sh.loadoutAt = e.timestamp
      sh.modules = (e.Modules ?? []).map((m: JEvent): ShipModule => ({
        slot: m.Slot, item: String(m.Item).toLowerCase(), on: m.On !== false, priority: m.Priority, health: m.Health,
        value: m.Value, ammoClip: m.AmmoInClip, ammoHopper: m.AmmoInHopper, eng: readEng(m.Engineering)
      }))
      s.currentShipId = e.ShipID
      if (!L.taxi) placeAtCurrentStation(s, sh)
      break
    }
    case 'SetUserShipName': {
      const sh = ship(s, e.ShipID, e.Ship)
      sh.name = String(e.UserShipName ?? sh.name).trim()
      sh.ident = String(e.UserShipId ?? sh.ident).trim()
      break
    }
    case 'ShipyardNew':
      s.currentShipId = e.NewShipID
      L.taxi = false
      ship(s, e.NewShipID, e.ShipType)
      feed(s, e, 'ship', `New ship: ${shipName(e.ShipType)}`)
      break
    case 'ShipyardBuy':
      if (e.StoreShipID != null && !L.taxi) placeAtCurrentStation(s, ship(s, e.StoreShipID, e.StoreOldShip))
      if (e.SellShipID != null) sellShip(s, e.SellShipID, e.SellOldShip, e.timestamp)
      break
    case 'ShipyardSell':
      sellShip(s, e.SellShipID, e.ShipType, e.timestamp)
      feed(s, e, 'ship', `Sold ${shipName(e.ShipType)} for ${cr(e.ShipPrice ?? 0)}`)
      break
    case 'ShipyardSwap':
      if (e.StoreShipID != null && !L.taxi) placeAtCurrentStation(s, ship(s, e.StoreShipID, e.StoreOldShip))
      s.currentShipId = e.ShipID
      L.taxi = false
      ship(s, e.ShipID, e.ShipType)
      feed(s, e, 'ship', `Switched to ${shipName(e.ShipType)}`)
      break
    case 'ShipyardTransfer': {
      const sh = ship(s, e.ShipID, e.ShipType)
      placeAtCurrentStation(s, sh)
      if (e.TransferTime) {
        sh.inTransit = true
        sh.arrivesAt = new Date(Date.parse(e.timestamp) + e.TransferTime * 1000).toISOString()
      }
      feed(s, e, 'ship', `Transfer ordered: ${shipName(e.ShipType)} from ${e.System}`)
      break
    }
    case 'StoredShips':
      for (const h of e.ShipsHere ?? []) {
        const sh = ship(s, h.ShipID, h.ShipType)
        Object.assign(sh, { system: e.StarSystem, station: e.StationName, marketId: e.MarketID, inTransit: false, arrivesAt: undefined, value: h.Value, hot: !!h.Hot })
        if (h.Name) sh.name = String(h.Name).trim()
      }
      for (const r of e.ShipsRemote ?? []) {
        const sh = ship(s, r.ShipID, r.ShipType)
        // A ship in transit is listed without a system: keep the destination and arrival time from its transfer.
        if (!r.InTransit) Object.assign(sh, { system: r.StarSystem, station: undefined, marketId: r.ShipMarketID, arrivesAt: undefined })
        Object.assign(sh, { inTransit: !!r.InTransit, value: r.Value, hot: !!r.Hot })
        if (r.Name) sh.name = String(r.Name).trim()
      }
      break
    case 'StoredModules':
      s.storedModules = (e.Items ?? []).map((m: JEvent): StoredModule => ({
        item: cleanSymbol(m.Name),
        label: moduleName(m.Name, m.Name_Localised),
        storageSlot: m.StorageSlot,
        system: m.StarSystem,
        marketId: m.MarketID,
        transferCost: m.TransferCost,
        transferTime: m.TransferTime,
        buyPrice: m.BuyPrice,
        hot: !!m.Hot,
        inTransit: !!m.InTransit,
        blueprint: m.EngineerModifications,
        level: m.Level,
        quality: m.Quality
      }))
      s.storedModulesAt = e.timestamp
      break

    // ---- engineers & materials ----
    case 'EngineerProgress': {
      const list = Array.isArray(e.Engineers) ? e.Engineers : [e]
      for (const x of list) {
        if (!x.Engineer) continue
        const prev = s.engineers[x.Engineer]
        s.engineers[x.Engineer] = { name: x.Engineer, id: x.EngineerID, progress: x.Progress ?? prev?.progress ?? 'Known', rank: x.Rank ?? prev?.rank, rankProgress: x.RankProgress ?? prev?.rankProgress }
        if (!Array.isArray(e.Engineers) && x.Rank != null && prev?.rank !== x.Rank) feed(s, e, 'alert', `${x.Engineer} grade ${x.Rank} unlocked`)
      }
      break
    }
    case 'Materials':
      for (const t of ['Raw', 'Manufactured', 'Encoded'] as MaterialType[]) {
        s.materials[t] = {}
        for (const m of e[t] ?? []) {
          const key = String(m.Name).toLowerCase()
          s.materials[t][key] = m.Count
          if (m.Name_Localised) s.materialLabels[key] = m.Name_Localised
        }
      }
      break
    case 'MaterialCollected':
      addMaterial(s, e.Name, e.Count ?? 1, e.Category, e.Name_Localised)
      s.session.materials += e.Count ?? 1
      feed(s, e, 'material', `+${e.Count ?? 1} ${e.Name_Localised ?? materialInfo(e.Name)?.name ?? e.Name}`)
      break
    case 'MaterialDiscarded':
      addMaterial(s, e.Name, -(e.Count ?? 1), e.Category)
      break
    case 'MaterialTrade':
      addMaterial(s, e.Paid?.Material, -(e.Paid?.Quantity ?? 0), e.Paid?.Category)
      addMaterial(s, e.Received?.Material, e.Received?.Quantity ?? 0, e.Received?.Category)
      feed(s, e, 'material', `Traded ${e.Paid?.Quantity} ${e.Paid?.Material_Localised ?? e.Paid?.Material} for ${e.Received?.Quantity} ${e.Received?.Material_Localised ?? e.Received?.Material}`)
      break
    case 'EngineerCraft':
      for (const i of e.Ingredients ?? []) addMaterial(s, i.Name, -(i.Count ?? 0))
      feed(s, e, 'ship', `${e.Engineer}: ${moduleName(e.Module)} G${e.Level}${e.ApplyExperimentalEffect ? ' + experimental' : ''}`)
      break
    case 'Synthesis':
      for (const i of e.Materials ?? []) addMaterial(s, i.Name, -(i.Count ?? 0))
      feed(s, e, 'material', `Synthesised ${e.Name}`)
      break
    case 'TechnologyBroker':
      for (const i of e.Materials ?? []) addMaterial(s, i.Name, -(i.Count ?? 0), i.Category)
      break
    case 'ScientificResearch':
      addMaterial(s, e.Name, -(e.Count ?? 0), e.Category)
      break
    case 'EngineerContribution':
      if (e.Type === 'Materials') addMaterial(s, e.Material, -(e.Quantity ?? 0))
      break

    // ---- inventory ----
    case 'Cargo':
      if (e.Vessel === 'Ship' && Array.isArray(e.Inventory)) applyCargoFile(s, e)
      break
    case 'ShipLocker':
      if (Array.isArray(e.Items)) applyLockerFile(s, e, 'locker')
      break
    case 'Backpack':
      if (Array.isArray(e.Items)) applyLockerFile(s, e, 'backpack')
      break

    // ---- mining ----
    case 'LaunchDrone':
      if (s.miningMark) s.miningMark.limpets++
      break
    case 'MiningRefined':
      recordRefined(s, e)
      break

    // ---- money, combat, missions ----
    case 'Bounty': {
      const v = e.TotalReward ?? e.Reward ?? 0
      s.session.bounties += v
      if (Array.isArray(e.Rewards) && e.Rewards.length) for (const r of e.Rewards) addVoucher(s.unbanked.bounties, factionName(r), r?.Reward)
      else addVoucher(s.unbanked.bounties, factionName(e), v)
      feed(s, e, 'combat', `Bounty ${cr(v)}${e.Target_Localised || e.Target ? ` · ${e.Target_Localised ?? shipName(e.Target)}` : ''}`)
      break
    }
    case 'FactionKillBond':
    case 'CapShipBond':
      s.session.bonds += e.Reward ?? 0
      addVoucher(s.unbanked.bonds, factionName(e, 'AwardingFaction'), e.Reward)
      feed(s, e, 'combat', `Combat bond ${cr(e.Reward ?? 0)} from ${e.AwardingFaction_Localised ?? e.AwardingFaction}`)
      break
    case 'RedeemVoucher': {
      const type = String(e.Type ?? '').toLowerCase()
      const factions: string[] = Array.isArray(e.Factions) ? e.Factions.map((f: JEvent) => String(f?.Faction ?? '')) : [String(e.Faction ?? '')]
      if (type === 'bounty') redeem(s.unbanked.bounties, factions)
      else if (type === 'combatbond') redeem(s.unbanked.bonds, factions)
      feed(s, e, 'money', `Redeemed ${e.Type} vouchers: ${cr(e.Amount ?? 0)}`)
      break
    }
    case 'Missions':
      applyMissionsSnapshot(s, e)
      break
    case 'WingJoin': {
      const others: string[] = Array.isArray(e.Others) ? e.Others.map((x: unknown) => str(x)).filter((x: string | undefined): x is string => !!x) : []
      s.wing = { members: [...new Set(others)], since: e.timestamp }
      feed(s, e, 'info', others.length ? `Joined a wing with ${others.join(', ')}` : 'Joined a wing')
      break
    }
    case 'WingAdd': {
      const name = str(e.Name)
      const w = (s.wing ??= { members: [], since: e.timestamp })
      if (name && !w.members.includes(name)) {
        w.members.push(name)
        feed(s, e, 'info', `${name} joined your wing`)
      }
      break
    }
    case 'WingLeave':
      if (s.wing) feed(s, e, 'info', 'Left the wing')
      s.wing = undefined
      break
    case 'MissionAccepted':
      acceptMission(s, e)
      feed(s, e, 'mission', `Mission accepted: ${e.LocalisedName ?? e.Name}`)
      break
    case 'MissionCompleted':
      s.session.missions++
      s.session.missionRewards += e.Reward ?? 0
      delete s.missions[String(e.MissionID)]
      for (const r of e.MaterialsReward ?? []) addMaterial(s, r.Name, r.Count ?? 0, r.Category_Localised ?? r.Category, r.Name_Localised)
      feed(s, e, 'mission', `Mission complete: ${e.LocalisedName ?? e.Name}${e.Reward ? ` · ${cr(e.Reward)}` : ''}`)
      break
    case 'MissionFailed': {
      const m = s.missions[String(e.MissionID)]
      if (m) m.state = 'failed'
      feed(s, e, 'alert', `Mission failed: ${e.LocalisedName ?? e.Name}`)
      break
    }
    case 'MissionAbandoned':
      delete s.missions[String(e.MissionID)]
      feed(s, e, 'mission', `Mission abandoned: ${e.LocalisedName ?? e.Name}`)
      break
    case 'MissionRedirected': {
      const m = s.missions[String(e.MissionID)]
      if (m) {
        m.system = str(e.NewDestinationSystem) ?? m.system
        m.station = str(e.NewDestinationStation)
        m.redirected = true
        if (m.state === 'active') m.state = 'complete'
      }
      const to = str(e.NewDestinationStation) ?? str(e.NewDestinationSystem)
      feed(s, e, 'mission', `Ready to hand in: ${e.LocalisedName ?? e.Name}${to ? ` · ${to}` : ''}`)
      break
    }
    case 'CargoDepot': {
      const m = s.missions[String(e.MissionID)]
      if (m && typeof e.TotalItemsToDeliver === 'number') {
        m.cargo = { commodity: m.cargo?.commodity ?? str(e.CargoType_Localised) ?? commodityName(e.CargoType ?? ''), count: e.TotalItemsToDeliver, delivered: e.ItemsDelivered ?? m.cargo?.delivered }
      }
      break
    }
    case 'ColonisationConstructionDepot':
      recordDepot(s, e)
      break
    case 'ColonisationContribution':
      recordContribution(s, e)
      break
    case 'SellExplorationData':
      s.session.exploration += e.TotalEarnings ?? (e.BaseValue ?? 0) + (e.Bonus ?? 0)
      sellExploration(s, Array.isArray(e.Systems) ? e.Systems.map(String) : [], e.TotalEarnings ?? (e.BaseValue ?? 0) + (e.Bonus ?? 0))
      feed(s, e, 'money', `Sold exploration data: ${cr(e.TotalEarnings ?? 0)}`)
      break
    case 'MultiSellExplorationData':
      s.session.exploration += e.TotalEarnings ?? 0
      sellExploration(s, Array.isArray(e.Discovered) ? e.Discovered.map((d: JEvent) => String(d?.SystemName ?? '')).filter(Boolean) : [], e.TotalEarnings ?? 0)
      feed(s, e, 'money', `Sold exploration data: ${cr(e.TotalEarnings ?? 0)}`)
      break
    case 'SellOrganicData': {
      const bio: JEvent[] = Array.isArray(e.BioData) ? e.BioData : []
      const v = bio.reduce((a: number, b: JEvent) => a + (b.Value ?? 0) + (b.Bonus ?? 0), 0)
      const u = s.unbanked
      for (const b of bio) {
        const sp = String(b?.Species ?? '')
        if (typeof b?.Value === 'number') u.organicPrices[sp] = b.Value
        const i = u.organic.findIndex((x) => x.species === sp)
        if (i >= 0) u.organic.splice(i, 1)
      }
      s.session.organic += v
      feed(s, e, 'money', `Sold organic data: ${cr(v)}`)
      break
    }
    case 'MarketSell': {
      const profit = (e.TotalSale ?? 0) - (e.AvgPricePaid ?? 0) * (e.Count ?? 0)
      s.session.trade += profit
      if (str(e.Type) && finite(e.SellPrice) && e.SellPrice > 0) s.sellPrices[cleanSymbol(e.Type)] = e.SellPrice
      feed(s, e, 'money', `Sold ${e.Count} t ${e.Type_Localised ?? commodityName(e.Type)} for ${cr(e.TotalSale ?? 0)}`)
      break
    }
    case 'MarketBuy':
      feed(s, e, 'money', `Bought ${e.Count} t ${e.Type_Localised ?? commodityName(e.Type)} for ${cr(e.TotalCost ?? 0)}`)
      break
    case 'Interdicted':
      feed(s, e, 'alert', `Interdicted${e.Interdictor_Localised || e.Interdictor ? ` by ${e.Interdictor_Localised ?? e.Interdictor}` : ''}${e.Submitted ? ' (submitted)' : ''}`)
      break
    case 'EscapeInterdiction':
      feed(s, e, 'travel', 'Escaped interdiction')
      break
    case 'Scan':
      recordScan(s, e)
      recordBody(s, e)
      break
    case 'ScanOrganic':
      // Log and Sample are the first two of three samples; Analyse completes it.
      if (e.ScanType === 'Analyse' && e.Species) {
        s.unbanked.organic.push({ species: String(e.Species), name: str(e.Species_Localised) ?? str(e.Genus_Localised) ?? 'Unknown species', at: e.timestamp })
        s.session.samples++
      }
      recordBioScan(s, e)
      break
    case 'Died': {
      const u = s.unbanked
      const lost = Object.values(u.bounties).reduce((a, b) => a + b, 0) + Object.values(u.bonds).reduce((a, b) => a + b, 0)
      const systems = Object.keys(u.exploration).length
      if (lost || systems || u.organic.length) {
        const parts = [lost ? `${cr(lost)} in vouchers` : '', systems ? `data from ${systems} system${systems === 1 ? '' : 's'}` : '', u.organic.length ? `${u.organic.length} organic sample${u.organic.length === 1 ? '' : 's'}` : ''].filter(Boolean)
        feed(s, e, 'alert', `Lost ${parts.join(', ')}`)
      }
      s.unbanked = { ...emptyUnbanked(), explorationSold: u.explorationSold, organicPrices: u.organicPrices }
      s.bioScan = undefined
      feed(s, e, 'alert', `Ship destroyed${e.KillerName_Localised || e.KillerName ? ` by ${e.KillerName_Localised ?? e.KillerName}` : ''}`)
      break
    }
    case 'Resurrect':
      feed(s, e, 'money', `Rebuy paid: ${cr(e.Cost ?? 0)}`)
      break
    case 'CommitCrime':
      feed(s, e, 'alert', `Crime: ${String(e.CrimeType ?? '').replace(/([a-z])([A-Z])/g, '$1 $2')}${e.Fine ? ` · fine ${cr(e.Fine)}` : ''}${e.Bounty ? ` · bounty ${cr(e.Bounty)}` : ''}`)
      break
    case 'FSSDiscoveryScan':
      feed(s, e, 'travel', `Discovery scan: ${e.BodyCount} bodies, ${e.NonBodyCount} other signals`)
      break
    case 'FSSAllBodiesFound':
      feed(s, e, 'travel', `All ${e.Count} bodies found in ${e.SystemName}`)
      break
    case 'FSSBodySignals':
    case 'SAASignalsFound':
      recordBioSignals(s, e)
      break
    case 'SAAScanComplete':
      // The event has no system name, but you can only map bodies in the system you're in.
      if (L.system && e.SystemAddress != null && e.SystemAddress === L.systemAddress && typeof e.BodyID === 'number') body(s, L.system, e.BodyID, e.BodyName).mapped = true
      s.session.mapped++
      feed(s, e, 'travel', `Mapped ${e.BodyName}`)
      break
    case 'HullDamage':
      if (e.PlayerPilot && e.Health < 0.5) feed(s, e, 'alert', `Hull at ${Math.round(e.Health * 100)}%`)
      break
    case 'ShieldState':
      feed(s, e, e.ShieldsUp ? 'info' : 'alert', e.ShieldsUp ? 'Shields back up' : 'Shields down')
      break
    case 'ModuleBuy':
      feed(s, e, 'ship', `Bought ${moduleName(e.BuyItem, e.BuyItem_Localised)} for ${cr(e.BuyPrice ?? 0)}`)
      break
    case 'ReceiveText':
      if (e.Channel === 'player' || e.Channel === 'wing' || e.Channel === 'friend' || e.Channel === 'squadron') feed(s, e, 'info', `${e.From_Localised ?? e.From}: ${e.Message_Localised ?? e.Message}`)
      break
  }

  // The ship you're flying is wherever you are, unless you left it to take a taxi or dropship.
  if (s.currentShipId != null && !L.taxi) {
    const cur = s.ships[String(s.currentShipId)]
    if (cur && L.system) {
      cur.system = L.system
      cur.station = L.docked ? L.station : undefined
      cur.marketId = L.docked ? L.marketId : undefined
      cur.inTransit = false
    }
  }
}

function sellShip(s: CommanderState, id: number, type: string | undefined, at: string) {
  const k = String(id)
  const t = s.ships[k]?.type ?? type ?? 'unknown'
  delete s.ships[k]
  s.soldShips.unshift({ id, type: t, at })
}

// ---- companion files (Status.json, Cargo.json, ShipLocker.json, Backpack.json, NavRoute.json) ----

export function applyStatusFile(s: CommanderState, j: JEvent): void {
  if (typeof j.Flags !== 'number') {
    s.status = { timestamp: j.timestamp, flags: 0, flags2: 0 }
    return
  }
  s.status = {
    timestamp: j.timestamp,
    flags: j.Flags,
    flags2: j.Flags2 ?? 0,
    pips: Array.isArray(j.Pips) ? (j.Pips as [number, number, number]) : undefined,
    fireGroup: j.FireGroup,
    guiFocus: j.GuiFocus,
    fuelMain: j.Fuel?.FuelMain,
    fuelReservoir: j.Fuel?.FuelReservoir,
    cargo: j.Cargo,
    legalState: j.LegalState,
    balance: j.Balance,
    latitude: j.Latitude,
    longitude: j.Longitude,
    altitude: j.Altitude,
    heading: j.Heading,
    planetRadius: j.PlanetRadius,
    bodyName: j.BodyName,
    destination: j.Destination?.Name_Localised ?? j.Destination?.Name,
    oxygen: j.Oxygen,
    health: j.Health,
    temperature: j.Temperature,
    gravity: j.Gravity
  }
  if (typeof j.Balance === 'number') s.commander.credits = j.Balance
}

export function applyCargoFile(s: CommanderState, j: JEvent): void {
  if (j.Vessel && j.Vessel !== 'Ship') return
  s.cargo = {
    items: inv(j.Inventory, (sym, loc) => commodityName(sym, loc)),
    count: j.Count ?? 0,
    at: j.timestamp
  }
}

export function applyLockerFile(s: CommanderState, j: JEvent, which: 'locker' | 'backpack'): void {
  const n = (sym: string, loc?: string) => loc ?? microName(sym)
  s[which] = { items: inv(j.Items, n), components: inv(j.Components, n), consumables: inv(j.Consumables, n), data: inv(j.Data, n), at: j.timestamp }
}

export function applyNavRouteFile(s: CommanderState, j: JEvent): void {
  if (j.event === 'NavRouteClear' || !Array.isArray(j.Route)) {
    s.navRoute = []
    return
  }
  const route = j.Route.map((h: JEvent) => ({ system: h.StarSystem, starClass: h.StarClass, starPos: h.StarPos as Vec3 }))
  // The game writes the file when you plot, not as you jump: drop the system you're in and the hops before it.
  s.navRoute = route.slice(route.findIndex((h: RouteHop) => h.system === s.location.system) + 1)
}
