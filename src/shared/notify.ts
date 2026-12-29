// Windows notifications: what to tell the player, worked out from the state. The main process shows them.
import type { CommanderState } from './types'
import type { Quest } from './quests'
import { FLAG, FLAG2, has } from './status'

export type AlertKind = 'missions' | 'fuel' | 'quests'

/** Each kind with its label and what sets it off, in the order the settings list them. */
export const ALERT_KINDS: [AlertKind, string, string][] = [
  ['missions', 'Mission about to expire', 'An active mission has 30 minutes or less left.'],
  ['fuel', 'Low fuel', 'The game warns of low fuel (under 25% of the main tank).'],
  ['quests', 'Quest step done', 'Your journals meet a step of a personal quest.']
]

export type AlertPrefs = Record<AlertKind, boolean>
export const DEFAULT_PREFS: AlertPrefs = { missions: true, fuel: true, quests: true }

/** Settings from disk or the renderer: every kind is on unless it is exactly false. */
export function sanitizePrefs(v: unknown): AlertPrefs {
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
  return { missions: o.missions !== false, fuel: o.fuel !== false, quests: o.quests !== false }
}

export interface Alert {
  kind: AlertKind
  title: string
  body: string
  /** The tab a click on the notification opens. */
  hash: string
}

export const MISSION_WARN_MS = 30 * 60_000
/** Journal events older than this mean the game isn't really running (it crashed, or never wrote Shutdown). */
const LIVE_MS = 3 * 3600_000
/** Status.json older than this is from an earlier session. */
const STATUS_MS = 5 * 60_000

const minutes = (ms: number): string => {
  const m = Math.max(1, Math.round(ms / 60_000))
  return `${m} min`
}

/** Whether the player is in the game now, so an alert is worth showing. */
export function playing(s: CommanderState, now: number): boolean {
  return s.gameRunning && s.lastEventAt != null && now - Date.parse(s.lastEventAt) < LIVE_MS
}

/**
 * Remembers what it already said, so each mission warns once and low fuel warns once until the tank is
 * above 25% again. Call check with each snapshot and on a timer: mission time runs out with no event.
 */
export class Alerts {
  private warned = new Set<number>()
  private lowFuel = false

  check(s: CommanderState, now: number): Alert[] {
    if (!playing(s, now)) return []
    const out: Alert[] = []

    const soon = Object.values(s.missions)
      .filter((m) => m.state === 'active' && m.expiry && !this.warned.has(m.id))
      .map((m) => ({ m, left: Date.parse(m.expiry!) - now }))
      .filter(({ left }) => left > 0 && left <= MISSION_WARN_MS)
      .sort((a, b) => a.left - b.left)
    for (const { m } of soon) this.warned.add(m.id)
    if (soon.length === 1) {
      const { m, left } = soon[0]
      out.push({ kind: 'missions', title: `Mission expires in ${minutes(left)}`, body: [m.name, m.system].filter(Boolean).join(' · '), hash: 'missions' })
    } else if (soon.length > 1) {
      out.push({
        kind: 'missions',
        title: `${soon.length} missions expire within 30 min`,
        body: soon.slice(0, 3).map(({ m, left }) => `${m.name} (${minutes(left)})`).join('\n') + (soon.length > 3 ? `\nand ${soon.length - 3} more` : ''),
        hash: 'missions'
      })
    }

    const st = s.status
    // Only your own ship's tank counts: not an SRV, a fighter, a taxi, someone else's ship or the main menu.
    const own = has(st?.flags, FLAG.InShip) && !has(st?.flags2, FLAG2.InTaxi) && !has(st?.flags2, FLAG2.InMulticrew)
    const fresh = !!st && own && now - Date.parse(st.timestamp) < STATUS_MS
    const low = fresh && has(st.flags, FLAG.LowFuel)
    if (low && !this.lowFuel) {
      const ship = s.currentShipId != null ? s.ships[String(s.currentShipId)] : undefined
      const tank = st?.fuelMain != null ? `${st.fuelMain.toFixed(1)} t${ship?.fuelMain ? ` of ${ship.fuelMain} t` : ''} in the main tank` : 'Under 25% in the main tank'
      out.push({ kind: 'fuel', title: 'Low fuel', body: `${tank}. Find a scoopable star (KGB FOAM) or a station.`, hash: 'hud' })
    }
    // Only a fresh Status.json without the flag clears it: a stale one says nothing about the tank now.
    if (low) this.lowFuel = true
    else if (fresh) this.lowFuel = false

    return out
  }
}

/** The steps latching just marked done, as one notification. */
export function questAlert(before: Quest[], after: Quest[]): Alert | undefined {
  const was = new Map(before.flatMap((q) => q.steps.map((st) => [`${q.id}/${st.id}`, !!st.done] as const)))
  const done = after.flatMap((q) => q.steps.filter((st) => st.done && was.get(`${q.id}/${st.id}`) === false).map((st) => ({ q, st })))
  if (!done.length) return undefined
  if (done.length === 1) return { kind: 'quests', title: 'Quest step done', body: `${done[0].st.title}\n${done[0].q.title}`, hash: 'missions-quests' }
  return {
    kind: 'quests',
    title: `${done.length} quest steps done`,
    body: done.slice(0, 3).map(({ st }) => st.title).join('\n') + (done.length > 3 ? `\nand ${done.length - 3} more` : ''),
    hash: 'missions-quests'
  }
}
