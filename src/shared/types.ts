import type { BlockId } from './overlay'

export type Vec3 = [number, number, number]

export interface Rank {
  rank: number
  progress: number
}

export interface Modifier {
  label: string
  value: number
  original: number
  lessIsGood: boolean
}

export interface ModuleEng {
  blueprint: string
  level: number
  quality: number
  engineer?: string
  /** The experimental's display name, as the journal localises it. */
  experimental?: string
  /** The experimental's symbol (`special_fsd_heavy`), which the ship planner needs to rebuild a loadout. */
  experimentalSymbol?: string
  modifiers: Modifier[]
}

export interface ShipModule {
  slot: string
  item: string
  on: boolean
  priority?: number
  health?: number
  value?: number
  ammoClip?: number
  ammoHopper?: number
  eng?: ModuleEng
}

export interface Ship {
  id: number
  type: string
  name: string
  ident: string
  hullValue?: number
  modulesValue?: number
  rebuy?: number
  maxJump?: number
  cargoCap?: number
  fuelMain?: number
  fuelReserve?: number
  unladenMass?: number
  hullHealth?: number
  modules: ShipModule[]
  loadoutAt?: string
  system?: string
  station?: string
  marketId?: number
  inTransit?: boolean
  arrivesAt?: string
  hot?: boolean
  value?: number
}

export interface SoldShip {
  id: number
  type: string
  at: string
}

export interface StoredModule {
  item: string
  label: string
  storageSlot: number
  system?: string
  marketId?: number
  transferCost?: number
  transferTime?: number
  buyPrice?: number
  hot?: boolean
  inTransit?: boolean
  blueprint?: string
  level?: number
  quality?: number
}

export interface Location {
  system?: string
  systemAddress?: number
  starPos?: Vec3
  body?: string
  bodyType?: string
  station?: string
  stationType?: string
  marketId?: number
  docked: boolean
  supercruise: boolean
  onFoot: boolean
  /** You left your ship behind by taxi or dropship, and haven't boarded one since. */
  taxi?: boolean
  allegiance?: string
  economy?: string
  government?: string
  security?: string
  population?: number
  controllingPower?: string
  powerplayState?: string
  faction?: string
}

export interface LiveStatus {
  timestamp: string
  flags: number
  flags2: number
  pips?: [number, number, number]
  fireGroup?: number
  guiFocus?: number
  fuelMain?: number
  fuelReservoir?: number
  cargo?: number
  legalState?: string
  balance?: number
  latitude?: number
  longitude?: number
  altitude?: number
  heading?: number
  /** Metres; Status.json gives it alongside latitude and longitude. */
  planetRadius?: number
  bodyName?: string
  destination?: string
  oxygen?: number
  health?: number
  temperature?: number
  gravity?: number
}

export interface RouteHop {
  system: string
  starClass: string
  starPos: Vec3
}

export interface InvItem {
  name: string
  label: string
  count: number
  stolen?: number
  mission?: boolean
}

export interface Locker {
  items: InvItem[]
  components: InvItem[]
  consumables: InvItem[]
  data: InvItem[]
  at?: string
}

export interface FeedItem {
  t: string
  kind: 'travel' | 'combat' | 'money' | 'material' | 'mission' | 'ship' | 'alert' | 'info'
  text: string
}

/** One play session, from LoadGame to Shutdown, to the main menu, or to the last event before a crash. */
export interface Session {
  start?: string
  startCredits?: number
  /** When the session ended; undefined while it runs. */
  end?: string
  /** Credits at the next login. The journal gives credits only at login, so this stays empty until then. */
  endCredits?: number
  jumps: number
  distance: number
  bounties: number
  bonds: number
  missions: number
  missionRewards: number
  /** Cartographic data sold. */
  exploration: number
  /** Organic data sold to Vista Genomics, bonuses included. */
  organic: number
  trade: number
  materials: number
  merits: number
  /** Bodies scanned that you could sell data for (nav beacon data left out; a body counts once until you sell it). */
  scans: number
  /** Bodies mapped with probes. */
  mapped: number
  /** Organic species analysed (3 samples each). */
  samples: number
  /** Absent when nothing was refined. */
  mining?: MiningRun
}

/** What a session's mining gave. Worth isn't kept: `miningTotals` works it out from the latest prices. */
export interface MiningRun {
  /** Tonnes per commodity symbol, as Cargo.json names it. */
  refined: { name: string; tonnes: number }[]
  /** From each drop into a ring to the last tonne refined there. A tonne refined with no drop before it adds none. */
  seconds: number
  /** Limpets launched in that time. */
  limpets: number
}

export type MaterialType = 'Raw' | 'Manufactured' | 'Encoded'

export interface Engineer {
  name: string
  id?: number
  progress: string
  rank?: number
  rankProgress?: number
}

/**
 * active: in progress. complete: objective done (redirected), go back and hand it in.
 * failed: failed but still listed by the game until the next login snapshot drops it.
 * Expiry is judged by the view against the clock, so an expired mission stays visible.
 */
export type MissionState = 'active' | 'complete' | 'failed'

export interface Mission {
  id: number
  name: string
  kind: string
  state: MissionState
  faction?: string
  system?: string
  station?: string
  reward?: number
  expiry?: string
  acceptedAt?: string
  wing?: boolean
  redirected?: boolean
  passengers?: { count: number; type?: string; vip?: boolean; wanted?: boolean }
  cargo?: { commodity: string; count: number; delivered?: number }
  kills?: { count?: number; target?: string; targetType?: string; faction?: string }
}

/** One record per station you have docked at, keyed by MarketID. */
export interface Station {
  marketId: number
  name: string
  type?: string
  system?: string
  faction?: string
  economy?: string
  government?: string
  allegiance?: string
  services: string[]
  distanceLs?: number
  /** Largest landing pad available: 'L', 'M' or 'S'. */
  pad?: 'L' | 'M' | 'S'
  firstDocked: string
  lastDocked: string
  docks: number
}

/** One commodity a colonisation build asks for. */
export interface BuildGood {
  /** Commodity symbol, lower case without `$` and `_name;`, as Cargo.json names it. */
  name: string
  label: string
  required: number
  /** Delivered so far. Inference, not checked in game: this includes what other commanders delivered. */
  provided: number
}

/**
 * A colonisation construction site, keyed by the depot's MarketID. The site's name and system come from `stations`.
 * Shapes are from the community schemas (jixxed/ed-journal-schemas, kayahr/ed-journal), not checked against real journals yet.
 */
export interface Build {
  marketId: number
  /** 0 to 1, from `ColonisationConstructionDepot`. */
  progress: number
  complete: boolean
  failed: boolean
  /** Empty until the first depot snapshot: a contribution alone doesn't list what the build needs. */
  goods: BuildGood[]
  /** What you delivered yourself, in tonnes per commodity symbol. */
  contributed: Record<string, number>
  firstSeen: string
  updatedAt: string
}

/** Exploration data scanned in one system and not sold yet. */
export interface UnsoldSystem {
  /** BodyIDs scanned (nav beacon data excluded: it can't be sold). */
  bodies: number[]
  /** Bodies nobody had discovered before you. */
  firstDiscoveries: number
  since: string
}

/** A body you scanned, mapped or landed on yourself. Kept for good: selling data or dying doesn't remove it. */
export interface Body {
  /** BodyID, unique within its system. */
  id: number
  name: string
  /** PlanetClass ('Earthlike body') or StarType ('K'), as the journal gives it. Unknown for a body you only landed on. */
  kind?: string
  star?: boolean
  distanceLs?: number
  landable?: boolean
  terraformable?: boolean
  /** Nobody had discovered it before you. */
  firstDiscovered?: boolean
  /** Mapped with probes. */
  mapped?: boolean
  landed?: boolean
  bio?: BodyBio
}

/** Biological signals on a body, and the species you analysed there. */
export interface BodyBio {
  /** One signal per species, from `FSSBodySignals` or `SAASignalsFound`. Undefined if you analysed without scanning. */
  signals?: number
  /** Genera found by mapping the body (`SAASignalsFound`). */
  genera?: { id: string; name: string }[]
  analysed: { genusId?: string; species: string; name: string }[]
}

/** An exobiology sample analysed and not sold yet. */
export interface OrganicSample {
  species: string
  name: string
  at: string
}

/**
 * The organism you're sampling now: Log is sample 1, the next two Sample events are 2 and 3, then Analyse completes it.
 * Analyse can come long after the third sample, often just before the next Log. A Log of another species starts over, as the game does.
 */
export interface BioScan {
  /** Species symbol, as `ScanOrganic` gives it. */
  species: string
  name: string
  genus?: string
  /** Genus symbol, for the minimum distance between samples. */
  genusId?: string
  systemAddress?: number
  /** System name, when you were there at the first scan: the game may write Analyse after you've left. */
  system?: string
  bodyId?: number
  /** Body name, when the app knows it from your location. */
  body?: string
  /** 1 to 3. */
  samples: number
  /**
   * Where you took each sample, from Status.json. Only for samples taken while the app runs:
   * the journal has no position, so a replay records none.
   */
  points?: { lat: number; lon: number }[]
  analysed: boolean
  at: string
}

/**
 * Earnings you're carrying but haven't cashed in: lost if the ship is destroyed.
 * Persists across logins; cleared by selling/redeeming, or by `Died`.
 */
export interface Unbanked {
  /** Bounty vouchers, by faction. */
  bounties: Record<string, number>
  /** Combat bonds, by awarding faction. */
  bonds: Record<string, number>
  /** Unsold cartographic data, by system name. */
  exploration: Record<string, UnsoldSystem>
  organic: OrganicSample[]
  /** Running totals of your own data sales, for the per-system estimate. The journal gives no per-body value. */
  explorationSold: { systems: number; credits: number }
  /** Vista Genomics price last paid per species symbol (bonus excluded), learned from your sales. */
  organicPrices: Record<string, number>
}

export interface CommanderState {
  commander: {
    name?: string
    fid?: string
    credits?: number
    loan?: number
    gameMode?: string
    group?: string
    odyssey?: boolean
    horizons?: boolean
    gameVersion?: string
    build?: string
  }
  gameRunning: boolean
  ranks: Record<string, Rank>
  reputation: Record<string, number>
  powerplay?: { power: string; rank: number; merits: number; timePledged?: number; joined?: string }
  location: Location
  currentShipId?: number
  ships: Record<string, Ship>
  soldShips: SoldShip[]
  storedModules: StoredModule[]
  storedModulesAt?: string
  engineers: Record<string, Engineer>
  missions: Record<string, Mission>
  /** The wing you're in this session; undefined when not in one. Cleared on login, logout and leaving. */
  wing?: { members: string[]; since: string }
  stations: Record<string, Station>
  /** Colonisation construction sites, by MarketID. Never cleared: a complete or failed build stays listed. */
  builds: Record<string, Build>
  unbanked: Unbanked
  /** Undefined until your first organic scan; cleared when the ship is destroyed. */
  bioScan?: BioScan
  /** While you're in a planetary ring: when you dropped in or last refined a tonne, and the limpets launched since. */
  miningMark?: { at: string; limpets: number }
  /** Unit price you last sold each commodity for, by symbol. */
  sellPrices: Record<string, number>
  materials: Record<MaterialType, Record<string, number>>
  materialLabels: Record<string, string>
  cargo: { items: InvItem[]; count: number; at?: string }
  locker: Locker
  backpack: Locker
  navRoute: RouteHop[]
  status?: LiveStatus
  statistics?: Record<string, Record<string, number | string>>
  /**
   * Net worth timeline, oldest first: one point per UTC day with a `Statistics` event (the last one that day).
   * `assets` is the game's Current_Wealth, `credits` the balance when it was written. Never cleared.
   */
  wealth: { t: string; assets: number; credits: number }[]
  systems: Record<string, [number, number, number, number]>
  /** Your own bodies, by system name. Nav beacon data and belt clusters are left out. */
  bodies: Record<string, Body[]>
  recentJumps: string[]
  feed: FeedItem[]
  session: Session
  /** Ended sessions, newest first, at most 500. */
  sessions: Session[]
  lastEventAt?: string
  journalFile?: string
  eventsProcessed: number
}

export interface Snapshot {
  state: CommanderState
  meta: { dir: string; error?: string; loading: boolean; files: number; cachedFiles?: number }
}

/** Overlay window state, owned by the main process and pushed to both windows. */
export interface OverlayState {
  visible: boolean
  editing: boolean
  opacity: number
  /** The blocks the overlay shows, top to bottom (Layout popup). */
  blocks: BlockId[]
  /** The global shortcuts that registered; undefined when another app already holds one. */
  keys: { toggle?: string; edit?: string; mark?: string }
}

/** Self-update state, owned by the main process and pushed to the main window. */
export interface UpdateState {
  /**
   * disabled: a dev build, which can't update. idle: no check yet (or automatic checks are off in settings).
   * error: the check failed (offline, or no public releases).
   */
  status: 'disabled' | 'idle' | 'checking' | 'none' | 'available' | 'downloading' | 'ready' | 'error'
  /** The running version. */
  current: string
  /** The newer version found, if any. */
  version?: string
  percent?: number
  /** Portable builds can't replace themselves: they link to the release page instead. */
  manualUrl?: string
  /** What's new in each release since the running one, newest first, from GitHub's release notes. */
  notes?: { version: string; items: string[] }[]
  /** The version the player chose Later on: its popup doesn't open again by itself. */
  skipped?: string
}
