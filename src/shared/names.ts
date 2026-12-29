import materialsData from './data/materials.json'
import modulesData from './data/modules.json'
import shipsData from './data/ships.json'
import commoditiesData from './data/commodities.json'
import microData from './data/microresources.json'
import blueprintsData from './data/blueprints.json'
import type { MaterialType } from './types'

/** category: the material trader's row ("1".."7" for raw). Absent for Guardian and Thargoid materials, which can't be traded. */
export interface MaterialInfo { name: string; type: MaterialType; grade: number; category?: string }
interface ModuleInfo { name: string; cat: string; cls: string; rating: string; mount?: string }

export const MATERIALS = materialsData as Record<string, MaterialInfo>
const MODULES = modulesData as Record<string, ModuleInfo>
const SHIPS = shipsData as Record<string, string>
/** rare: a rare good, sold at one station and worth more the farther from it you sell. */
const COMMODITIES = commoditiesData as Record<string, { name: string; cat: string; rare?: boolean }>
const MICRO = microData as Record<string, { name: string; cat: string }>

/** Storage cap per material grade (raw, manufactured and encoded share it). */
export const MATERIAL_CAP: Record<number, number> = { 1: 300, 2: 250, 3: 200, 4: 150, 5: 100 }

export const GRADE_NAMES: Record<MaterialType, string[]> = {
  Raw: ['', 'Very common', 'Common', 'Standard', 'Rare', 'Very rare'],
  Manufactured: ['', 'Very common', 'Common', 'Standard', 'Rare', 'Very rare'],
  Encoded: ['', 'Very common', 'Common', 'Standard', 'Rare', 'Very rare']
}

// Journal symbols are untrusted: "constructor" must not find Object.prototype.
export const own = <T,>(table: Record<string, T>, sym: string): T | undefined => (Object.hasOwn(table, sym) ? table[sym] : undefined)

export function materialInfo(sym: string): MaterialInfo | undefined {
  return own(MATERIALS, sym.toLowerCase())
}

export function shipName(type: string): string {
  return SHIPS[type.toLowerCase()] ?? type.replace(/_/g, ' ')
}

/** "$int_cargorack_size4_class1_name;" -> "int_cargorack_size4_class1" */
export function cleanSymbol(sym: string): string {
  return sym.replace(/^\$/, '').replace(/_name;$/i, '').replace(/;$/, '').toLowerCase()
}

const SIZE = ['', 'small', 'medium', 'large', 'huge']

export function moduleName(item: string, fallback?: string): string {
  const key = cleanSymbol(item)
  const m = MODULES[key]
  if (!m) return fallback ?? prettify(key)
  if (m.cat === 'hardpoint') {
    const bits = [m.mount?.toLowerCase(), SIZE[Number(m.cls)]].filter(Boolean)
    return bits.length ? `${m.name} (${bits.join(', ')})` : m.name
  }
  if (key.includes('_armour_')) return m.name
  if (m.cls && /^[A-E]$/.test(m.rating)) return `${m.cls}${m.rating} ${m.name}`
  return m.name
}

export function isCosmetic(item: string): boolean {
  return /paintjob|decal|nameplate|voicepack|shipkit|bobble|weaponcustomisation|enginecustomisation|string_lights|cockpit|_skin|modularcargobaydoor|planetapproachsuite/i.test(item)
}

export function commodityName(sym: string, fallback?: string): string {
  return own(COMMODITIES, sym.toLowerCase())?.name ?? fallback ?? prettify(sym)
}

export const isRareCommodity = (sym: string): boolean => own(COMMODITIES, sym.toLowerCase())?.rare === true

export function microName(sym: string, fallback?: string): string {
  return own(MICRO, sym.toLowerCase())?.name ?? fallback ?? prettify(sym)
}

const BLUEPRINTS: Record<string, string> = {
  Weapon_ShortRange: 'Short Range Blaster',
  Weapon_LongRange: 'Long Range',
  Weapon_Efficient: 'Efficient',
  Weapon_Overcharged: 'Overcharged',
  Weapon_RapidFire: 'Rapid Fire',
  Weapon_HighCapacity: 'High Capacity',
  Weapon_Focused: 'Focused',
  Weapon_LightWeight: 'Lightweight',
  Weapon_Sturdy: 'Sturdy',
  Weapon_DoubleShot: 'Double Shot',
  FSD_LongRange: 'Increased Range',
  FSD_FastBoot: 'Faster Boot Sequence',
  FSD_Shielded: 'Shielded',
  Engine_Dirty: 'Dirty Drive Tuning',
  Engine_Tuned: 'Clean Drive Tuning',
  Engine_Reinforced: 'Strengthened',
  PowerPlant_Boosted: 'Overcharged',
  PowerPlant_Armoured: 'Armoured',
  PowerPlant_Stealth: 'Low Emissions',
  PowerDistributor_HighFrequency: 'Charge Enhanced',
  PowerDistributor_HighCapacity: 'High Charge Capacity',
  PowerDistributor_PriorityEngines: 'Engine Focused',
  PowerDistributor_PrioritySystems: 'System Focused',
  PowerDistributor_PriorityWeapons: 'Weapon Focused',
  PowerDistributor_Shielded: 'Shielded',
  ShieldGenerator_Reinforced: 'Reinforced',
  ShieldGenerator_Thermic: 'Thermal Resistant',
  ShieldGenerator_Kinetic: 'Kinetic Resistant',
  ShieldGenerator_Optimised: 'Enhanced Low Power',
  ShieldBooster_HeavyDuty: 'Heavy Duty',
  ShieldBooster_Resistive: 'Resistance Augmented',
  ShieldBooster_Thermic: 'Thermal Resistant',
  ShieldBooster_Kinetic: 'Kinetic Resistant',
  ShieldBooster_Explosive: 'Blast Resistant',
  Armour_HeavyDuty: 'Heavy Duty',
  Armour_Advanced: 'Lightweight',
  Armour_Thermic: 'Thermal Resistant',
  Armour_Kinetic: 'Kinetic Resistant',
  Armour_Explosive: 'Blast Resistant',
  HullReinforcement_HeavyDuty: 'Heavy Duty',
  HullReinforcement_Advanced: 'Lightweight',
  HullReinforcement_Thermic: 'Thermal Resistant',
  HullReinforcement_Kinetic: 'Kinetic Resistant',
  HullReinforcement_Explosive: 'Blast Resistant',
  Sensor_LongRange: 'Long Range',
  Sensor_WideAngle: 'Wide Angle',
  Sensor_LightWeight: 'Lightweight',
  ShieldCellBank_Rapid: 'Rapid Charge',
  ShieldCellBank_Specialised: 'Specialised'
}

const BLUEPRINT_TABLE = blueprintsData as Record<string, { name: string }>

/** The hand-kept names first, then the blueprint table's, then a guess from the symbol. */
export function blueprintName(bp: string): string {
  // Journal values are untrusted: "constructor" must not find Object.prototype.
  if (Object.hasOwn(BLUEPRINTS, bp)) return BLUEPRINTS[bp]
  if (Object.hasOwn(BLUEPRINT_TABLE, bp)) return BLUEPRINT_TABLE[bp].name
  return prettify(bp.includes('_') ? bp.slice(bp.indexOf('_') + 1) : bp)
}

export function prettify(s: string): string {
  return s
    .replace(/[_$;]/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^./, (c) => c.toUpperCase())
}

export type SlotGroup = 'Hardpoints' | 'Utility' | 'Core' | 'Optional' | 'Military' | 'Other'

const CORE: Record<string, string> = {
  Armour: 'Armour',
  PowerPlant: 'Power plant',
  MainEngines: 'Thrusters',
  FrameShiftDrive: 'FSD',
  LifeSupport: 'Life support',
  PowerDistributor: 'Distributor',
  Radar: 'Sensors',
  FuelTank: 'Fuel tank'
}

export function slotInfo(slot: string): { group: SlotGroup; label: string; order: number } {
  const hp = slot.match(/^(Huge|Large|Medium|Small)Hardpoint(\d+)$/)
  if (hp) return { group: 'Hardpoints', label: `${hp[1]} ${hp[2]}`, order: ['Huge', 'Large', 'Medium', 'Small'].indexOf(hp[1]) * 10 + Number(hp[2]) }
  const tiny = slot.match(/^TinyHardpoint(\d+)$/)
  if (tiny) return { group: 'Utility', label: `Utility ${tiny[1]}`, order: Number(tiny[1]) }
  if (CORE[slot]) return { group: 'Core', label: CORE[slot], order: Object.keys(CORE).indexOf(slot) }
  const opt = slot.match(/^Slot(\d+)_Size(\d+)$/)
  if (opt) return { group: 'Optional', label: `Size ${opt[2]}`, order: Number(opt[1]) }
  const mil = slot.match(/^Military(\d+)$/)
  if (mil) return { group: 'Military', label: `Military ${mil[1]}`, order: Number(mil[1]) }
  return { group: 'Other', label: prettify(slot), order: 99 }
}

export const STAR_CLASS_SCOOPABLE = 'KGBFOAM'

/** Case, spacing and punctuation-free form for matching names typed by people or LLMs. */
export const normName = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '')

/** "Krait Mk II" / "krait_mkii" -> "krait_mkii" */
export function findShipType(name: string): string | undefined {
  const n = normName(name)
  if (!n) return undefined
  return Object.keys(SHIPS).find((k) => normName(k) === n || normName(SHIPS[k]) === n)
}

/** "Pharmaceutical Isolators" / "pharmaceuticalisolators" -> "pharmaceuticalisolators" */
export function findMaterial(name: string): string | undefined {
  const n = normName(name)
  if (!n) return undefined
  return Object.keys(MATERIALS).find((k) => normName(k) === n || normName(MATERIALS[k].name) === n)
}
