import type { Ship } from './types'

// Bit meanings for Status.json "Flags" and "Flags2" (Frontier journal manual).
export const FLAG = {
  Docked: 0,
  Landed: 1,
  GearDown: 2,
  ShieldsUp: 3,
  Supercruise: 4,
  FlightAssistOff: 5,
  Hardpoints: 6,
  InWing: 7,
  Lights: 8,
  CargoScoop: 9,
  SilentRunning: 10,
  Scooping: 11,
  SrvHandbrake: 12,
  SrvTurretView: 13,
  SrvTurretRetracted: 14,
  SrvDriveAssist: 15,
  MassLocked: 16,
  FsdCharging: 17,
  FsdCooldown: 18,
  LowFuel: 19,
  Overheating: 20,
  HasLatLong: 21,
  InDanger: 22,
  Interdicted: 23,
  InShip: 24,
  InFighter: 25,
  InSrv: 26,
  AnalysisMode: 27,
  NightVision: 28,
  AltitudeFromRadius: 29,
  FsdJump: 30,
  SrvHighBeam: 31
} as const

export const FLAG2 = {
  OnFoot: 0,
  InTaxi: 1,
  InMulticrew: 2,
  OnFootInStation: 3,
  OnFootOnPlanet: 4,
  AimDownSight: 5,
  LowOxygen: 6,
  LowHealth: 7,
  Cold: 8,
  Hot: 9,
  VeryCold: 10,
  VeryHot: 11,
  GlideMode: 12,
  OnFootInHangar: 13,
  OnFootSocialSpace: 14,
  OnFootExterior: 15,
  BreathableAtmosphere: 16,
  TelepresenceMulticrew: 17,
  PhysicalMulticrew: 18,
  FsdHyperdriveCharging: 19
} as const

export const has = (flags: number | undefined, bit: number): boolean => ((flags ?? 0) & (1 << bit)) !== 0

export interface Chip {
  label: string
  tone: 'ok' | 'warn' | 'bad' | 'info'
}

/** Short status chips for the HUD, most important first. */
export function statusChips(flags = 0, flags2 = 0, legal?: string): Chip[] {
  const c: Chip[] = []
  const f = (b: number) => has(flags, b)
  const g = (b: number) => has(flags2, b)
  if (f(FLAG.Interdicted)) c.push({ label: 'Being interdicted', tone: 'bad' })
  if (f(FLAG.InDanger)) c.push({ label: 'In danger', tone: 'bad' })
  if (f(FLAG.Overheating)) c.push({ label: 'Overheating', tone: 'bad' })
  if (f(FLAG.LowFuel)) c.push({ label: 'Low fuel', tone: 'bad' })
  if (g(FLAG2.LowOxygen)) c.push({ label: 'Low oxygen', tone: 'bad' })
  if (g(FLAG2.LowHealth)) c.push({ label: 'Low health', tone: 'bad' })
  if (legal && legal !== 'Clean') c.push({ label: legal.replace(/([a-z])([A-Z])/g, '$1 $2'), tone: 'warn' })
  if (f(FLAG.FsdJump)) c.push({ label: 'Jumping', tone: 'info' })
  else if (f(FLAG.FsdCharging) || g(FLAG2.FsdHyperdriveCharging)) c.push({ label: 'FSD charging', tone: 'info' })
  if (f(FLAG.FsdCooldown)) c.push({ label: 'FSD cooldown', tone: 'info' })
  if (f(FLAG.MassLocked)) c.push({ label: 'Mass locked', tone: 'warn' })
  if (f(FLAG.Hardpoints)) c.push({ label: 'Hardpoints out', tone: 'warn' })
  if (f(FLAG.SilentRunning)) c.push({ label: 'Silent running', tone: 'warn' })
  if (f(FLAG.Scooping)) c.push({ label: 'Fuel scooping', tone: 'ok' })
  if (f(FLAG.CargoScoop)) c.push({ label: 'Cargo scoop open', tone: 'info' })
  if (f(FLAG.GearDown)) c.push({ label: 'Gear down', tone: 'info' })
  if (f(FLAG.FlightAssistOff)) c.push({ label: 'Flight assist off', tone: 'info' })
  if (f(FLAG.AnalysisMode)) c.push({ label: 'Analysis mode', tone: 'info' })
  if (f(FLAG.InWing)) c.push({ label: 'In wing', tone: 'ok' })
  if (f(FLAG.ShieldsUp) && f(FLAG.InShip)) c.push({ label: 'Shields up', tone: 'ok' })
  return c
}

/** Where the player is, in one word. */
export function modeLabel(flags = 0, flags2 = 0): string {
  const f = (b: number) => has(flags, b)
  const g = (b: number) => has(flags2, b)
  if (g(FLAG2.OnFoot)) return 'On foot'
  if (f(FLAG.InSrv)) return 'In SRV'
  if (f(FLAG.InFighter)) return 'In fighter'
  if (f(FLAG.Docked)) return 'Docked'
  if (f(FLAG.Landed)) return 'Landed'
  if (f(FLAG.Supercruise)) return 'Supercruise'
  if (f(FLAG.InShip)) return 'Normal space'
  return 'Offline'
}

/** A transferred ship is under way until its arrival time: the game writes no event when it arrives. */
export const isInTransit = (sh: Ship, now = Date.now()): boolean => !!sh.inTransit && !(sh.arrivesAt && Date.parse(sh.arrivesAt) <= now)

/** K, G, B, F, O, A, M and their giants ("M_RedGiant"), but not "MS" or "AeBe". */
export const isScoopable = (starClass: string | undefined): boolean => /^[KGBFOAM](_|$)/.test(starClass ?? '')
