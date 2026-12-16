// Saved ship builds (Ships → Planner): the player's own data, like pins. No Almanac import here,
// so the main process can check builds without bundling the ship data.

/** One module of a saved build, in the journal's Loadout shape. */
export interface SavedModule {
  Slot: string
  Item: string
  On?: boolean
  Priority?: number
  Engineering?: {
    BlueprintName: string
    Level: number
    Quality: number
    ExperimentalEffect?: string
    Modifiers?: { Label: string; Value: number; OriginalValue?: number; LessIsGood?: number }[]
  }
}

/** A build as a journal-shaped Loadout, which `ShipLoadout.fromLoadout` reads back. */
export interface SavedLoadout {
  Ship: string
  Modules: SavedModule[]
}

export interface SavedBuild {
  id: string
  name: string
  /** The fleet ship the build started from, if any. */
  shipId?: number
  loadout: SavedLoadout
  savedAt: string
}

/** How many builds the app keeps. */
export const MAX_BUILDS = 100
const SYMBOL = /^[\w-]{1,80}$/
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

function sanitizeModule(v: unknown): SavedModule | undefined {
  if (!obj(v) || typeof v.Slot !== 'string' || !SYMBOL.test(v.Slot) || typeof v.Item !== 'string' || !SYMBOL.test(v.Item)) return undefined
  const m: SavedModule = { Slot: v.Slot, Item: v.Item }
  if (typeof v.On === 'boolean') m.On = v.On
  if (num(v.Priority) && v.Priority >= 0 && v.Priority <= 5) m.Priority = Math.round(v.Priority)
  const e = v.Engineering
  if (obj(e) && typeof e.BlueprintName === 'string' && SYMBOL.test(e.BlueprintName) && num(e.Level) && num(e.Quality)) {
    m.Engineering = { BlueprintName: e.BlueprintName, Level: e.Level, Quality: e.Quality }
    if (typeof e.ExperimentalEffect === 'string' && SYMBOL.test(e.ExperimentalEffect)) m.Engineering.ExperimentalEffect = e.ExperimentalEffect
    if (Array.isArray(e.Modifiers)) {
      m.Engineering.Modifiers = e.Modifiers.slice(0, 40).flatMap((x) => obj(x) && typeof x.Label === 'string' && SYMBOL.test(x.Label) && num(x.Value)
        ? [{ Label: x.Label, Value: x.Value, ...(num(x.OriginalValue) ? { OriginalValue: x.OriginalValue } : {}), ...(num(x.LessIsGood) ? { LessIsGood: x.LessIsGood } : {}) }]
        : [])
    }
  }
  return m
}

/** Re-checks builds read from disk or sent over IPC; drops anything malformed. */
export function sanitizeBuilds(v: unknown): SavedBuild[] {
  if (!Array.isArray(v)) return []
  const out: SavedBuild[] = []
  for (const b of v.slice(0, MAX_BUILDS)) {
    if (!obj(b) || !obj(b.loadout)) continue
    const id = typeof b.id === 'string' ? b.id.slice(0, 60) : ''
    const name = typeof b.name === 'string' ? b.name.trim().slice(0, 60) : ''
    const l = b.loadout
    if (!id || !name || typeof l.Ship !== 'string' || !SYMBOL.test(l.Ship) || !Array.isArray(l.Modules)) continue
    const modules = l.Modules.slice(0, 120).map(sanitizeModule).filter((m): m is SavedModule => !!m)
    out.push({
      id,
      name,
      shipId: num(b.shipId) && Number.isSafeInteger(b.shipId) ? b.shipId : undefined,
      loadout: { Ship: l.Ship, Modules: modules },
      savedAt: typeof b.savedAt === 'string' && !Number.isNaN(Date.parse(b.savedAt)) ? b.savedAt : new Date(0).toISOString()
    })
  }
  return out
}
