// Surface waypoints: spots on a planet you can follow with a compass.
// Positions come from Status.json (Latitude, Longitude, Heading, PlanetRadius, BodyName),
// which the game writes whenever you're near a body: flying low, landed, in the SRV or on foot.
import type { LiveStatus } from './types'

export interface Waypoint {
  id: string
  name: string
  /** The body the coordinates are on, as Status.json names it (e.g. "Gliese 875 1 a"). */
  body: string
  lat: number
  lon: number
  /** When it was added (ISO time). */
  at: string
}

export interface Waypoints {
  list: Waypoint[]
  /** The waypoint the compass points to. */
  active?: string
}

const MAX = { list: 200, name: 60, body: 80, id: 60 }
/** Closer than this counts as being there. */
export const ARRIVED_M = 50

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
const validLat = (n: unknown): n is number => finite(n) && n >= -90 && n <= 90
const validLon = (n: unknown): n is number => finite(n) && n >= -180 && n <= 180

export function sanitizeWaypoints(v: unknown): Waypoints {
  const r = v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
  const list: Waypoint[] = []
  const seen = new Set<string>()
  for (const w of Array.isArray(r.list) ? r.list.slice(0, MAX.list) : []) {
    if (!w || typeof w !== 'object') continue
    const x = w as Record<string, unknown>
    const id = typeof x.id === 'string' ? x.id.slice(0, MAX.id) : ''
    const name = typeof x.name === 'string' ? x.name.trim().slice(0, MAX.name) : ''
    const body = typeof x.body === 'string' ? x.body.trim().slice(0, MAX.body) : ''
    if (!id || seen.has(id) || !name || !body || !validLat(x.lat) || !validLon(x.lon)) continue
    seen.add(id)
    const at = typeof x.at === 'string' && !Number.isNaN(Date.parse(x.at)) ? x.at : new Date(0).toISOString()
    list.push({ id, name, body, lat: x.lat, lon: x.lon, at })
  }
  const active = typeof r.active === 'string' && seen.has(r.active) ? r.active : undefined
  return { list, active }
}

/**
 * Reads a latitude and longitude from pasted text: "12.34, -56.78", "Lat: 12.34 Lon: -56.78",
 * "12.34° / -56.78°" and the like. The first number is the latitude. Hemisphere letters
 * (12.3 S, 45.6 W) flip the sign.
 */
export function parseCoords(text: string): { lat: number; lon: number } | undefined {
  const nums = [...text.matchAll(/([-+]?\d+(?:[.,]\d+)?)\s*°?\s*([NSEW])?(?![a-z])/gi)]
  if (nums.length < 2) return undefined
  const read = (m: RegExpMatchArray) => {
    let n = Number(m[1].replace(',', '.'))
    const h = m[2]?.toUpperCase()
    if (h === 'S' || h === 'W') n = -Math.abs(n)
    return n
  }
  const lat = read(nums[0])
  const lon = read(nums[1])
  if (!validLat(lat) || !validLon(lon)) return undefined
  return { lat, lon }
}

const rad = (d: number) => (d * Math.PI) / 180
const deg = (r: number) => (r * 180) / Math.PI
export const norm360 = (d: number) => ((d % 360) + 360) % 360

/** Great-circle distance in metres on a sphere of the given radius (metres). */
export function distance(lat1: number, lon1: number, lat2: number, lon2: number, radius: number): number {
  const dLat = rad(lat2 - lat1)
  const dLon = rad(lon2 - lon1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2
  return 2 * radius * Math.asin(Math.min(1, Math.sqrt(a)))
}

/** Initial compass bearing from the first point to the second, 0 = north, 90 = east. */
export function bearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const p1 = rad(lat1)
  const p2 = rad(lat2)
  const dLon = rad(lon2 - lon1)
  const y = Math.sin(dLon) * Math.cos(p2)
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dLon)
  return norm360(deg(Math.atan2(y, x)))
}

const bodyKey = (b: string) => b.trim().toLowerCase().replace(/\s+/g, ' ')
export const sameBody = (a?: string, b?: string): boolean => !!a && !!b && bodyKey(a) === bodyKey(b)

export type Guidance =
  | { kind: 'no-position' }
  | { kind: 'other-body'; here?: string }
  | {
      kind: 'ok'
      /** Metres, when Status.json gives the planet's radius. */
      distance?: number
      /** Compass bearing to the waypoint. */
      bearing: number
      /** Where the waypoint is relative to where you face (0 = dead ahead, 90 = right), when the heading is known. */
      relative?: number
      arrived: boolean
    }

/** Where a waypoint is from the position in Status.json. */
export function guide(st: LiveStatus | undefined, wp: Waypoint): Guidance {
  if (!st || !finite(st.latitude) || !finite(st.longitude)) return { kind: 'no-position' }
  if (!sameBody(st.bodyName, wp.body)) return { kind: 'other-body', here: st.bodyName }
  const b = bearing(st.latitude, st.longitude, wp.lat, wp.lon)
  const d = finite(st.planetRadius) && st.planetRadius > 0 ? distance(st.latitude, st.longitude, wp.lat, wp.lon, st.planetRadius) : undefined
  return {
    kind: 'ok',
    distance: d,
    bearing: b,
    relative: finite(st.heading) ? norm360(b - st.heading) : undefined,
    arrived: d != null && d < ARRIVED_M
  }
}

/** "350 m", "4.2 km", "126 km". */
export function formatDistance(m: number): string {
  if (m < 1000) return `${Math.round(m)} m`
  if (m < 100_000) return `${(m / 1000).toFixed(1)} km`
  return `${Math.round(m / 1000).toLocaleString('en-GB')} km`
}

const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
/** "NE 47°". */
export function formatBearing(b: number): string {
  return `${POINTS[Math.round(norm360(b) / 45) % 8]} ${Math.round(norm360(b)) % 360}°`
}

export const formatCoords = (lat: number, lon: number): string => `${lat.toFixed(4)}, ${lon.toFixed(4)}`

/** The waypoint Status.json says you're standing on, ready to add. */
export function waypointHere(st: LiveStatus | undefined, name: string, id: string, at: string): Waypoint | undefined {
  if (!st || !validLat(st.latitude) || !validLon(st.longitude) || !st.bodyName) return undefined
  return { id, name, body: st.bodyName, lat: st.latitude, lon: st.longitude, at }
}
