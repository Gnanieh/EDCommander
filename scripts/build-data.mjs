// Rebuilds src/shared/data/*.json from EDCD's FDevIDs reference tables.
// Run with: npm run data
import { writeFile } from 'node:fs/promises'
import { EXPERIMENTAL_EFFECT_COSTS } from '@elite-dangerous-almanac/core/ships/experimental-effect-costs'
import { BLUEPRINTS as ALMANAC_BLUEPRINTS } from '@elite-dangerous-almanac/core/ships/blueprints'
import { BLUEPRINT_COSTS, BLUEPRINT_MERC_COIN_COSTS } from '@elite-dangerous-almanac/core/ships/blueprint-costs'
import { ALL_COMMODITIES } from '@elite-dangerous-almanac/core/commodities'
import { ALL_MATERIALS, ALL_MICRO_RESOURCES } from '@elite-dangerous-almanac/core/materials'

const BASE = 'https://raw.githubusercontent.com/EDCD/FDevIDs/master/'
const OUT = new URL('../src/shared/data/', import.meta.url)

function parseCsv(text) {
  const rows = []
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    const cells = []
    let cur = ''
    let q = false
    for (let i = 0; i < line.length; i++) {
      const c = line[i]
      if (q) {
        if (c === '"' && line[i + 1] === '"') { cur += '"'; i++ }
        else if (c === '"') q = false
        else cur += c
      } else if (c === '"') q = true
      else if (c === ',') { cells.push(cur); cur = '' }
      else cur += c
    }
    cells.push(cur)
    rows.push(cells)
  }
  const [head, ...body] = rows
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])))
}

async function table(name) {
  const res = await fetch(BASE + name + '.csv')
  if (!res.ok) throw new Error(`${name}.csv: HTTP ${res.status}`)
  return parseCsv(await res.text())
}

async function save(name, data) {
  await writeFile(new URL(name + '.json', OUT), JSON.stringify(data))
  console.log(`${name}.json: ${Object.keys(data).length} entries`)
}

const materials = {}
for (const r of await table('material')) {
  // category: the material trader's row. "None" (Guardian, Thargoid) can't be traded, so it's left out.
  const category = r.category && r.category !== 'None' ? r.category : undefined
  materials[r.symbol.toLowerCase()] = { name: r.name.trim(), type: r.type, grade: Number(r.rarity), category }
}
// Almanac-Core fills in the names EDCD's tables don't list yet (Thargoid materials, rare goods, Powerplay
// data). Where both name an entry and the names differ, EDCD's stays and the script prints both.
const capital = (s) => s[0].toUpperCase() + s.slice(1)
function fillFromAlmanac(what, table, list, entry) {
  let added = 0
  for (const x of Array.isArray(list) ? list : Object.values(list)) {
    const k = x.symbol.toLowerCase()
    if (!table[k]) {
      table[k] = entry(x)
      added++
    } else if (table[k].name !== x.name) console.log(`${what} ${k}: keeps EDCD's "${table[k].name}", not Almanac's "${x.name}"`)
  }
  console.log(`${what}: ${added} added from Almanac`)
}
// Materials EDCD lacks are Guardian or Thargoid ones, which traders don't take, so they get no category.
fillFromAlmanac('materials', materials, ALL_MATERIALS, (m) => ({ name: m.name, type: capital(m.category), grade: m.grade }))
await save('materials', materials)

// Engineering recipes from EDCD/coriolis-data, keyed by the journal's BlueprintName / ExperimentalEffect.
// Material names become symbols; an unknown name stops the build so a rename upstream can't slip through.
const CORIOLIS = 'https://raw.githubusercontent.com/EDCD/coriolis-data/master/'
async function coriolisRaw(path) {
  const res = await fetch(CORIOLIS + path)
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`)
  return res.text()
}
const coriolis = async (name) => JSON.parse(await coriolisRaw(`modifications/${name}.json`))
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const bySymbolName = new Map(Object.entries(materials).map(([k, m]) => [norm(m.name), k]))
bySymbolName.set(norm('Adaptive Encyptors Capture'), 'adaptiveencryptors') // typo upstream
function recipe(components, where) {
  const out = {}
  for (const [name, n] of Object.entries(components)) {
    const sym = bySymbolName.get(norm(name))
    if (!sym) throw new Error(`${where}: unknown material "${name}"`)
    out[sym] = n
  }
  return out
}
// Blueprints that fit several module types get one group name instead of their first module's.
const GROUP = {
  Misc_LightWeight: 'Utility mounts', Misc_Reinforced: 'Utility mounts', Misc_Shielded: 'Utility mounts',
  Sensor_FastScan: 'Scanners', Scanner_LongRange: 'Scanners', Scanner_WideAngle: 'Scanners'
}
const titleCase = (s) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase())

// Experimental recipes come from Almanac-Core where it has the symbol. coriolis-data gives some
// experimentals another module's recipe (Thermo Block on a shield generator gets the booster's);
// docs/ALMANAC-CORE-REVIEW.md lists them. The script prints every recipe Almanac changes.
function almanacCost(list, where) {
  const out = {}
  for (const m of list) {
    const sym = m.symbol.toLowerCase()
    if (!materials[sym]) throw new Error(`${where}: unknown Almanac material "${m.symbol}"`)
    out[sym] = m.count
  }
  return out
}
const almanacRecipe = (k) => (EXPERIMENTAL_EFFECT_COSTS[k] ? almanacCost(EXPERIMENTAL_EFFECT_COSTS[k], k) : undefined)
const sameRecipe = (a, b) => Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, n]) => b[k] === n)
const specials = await coriolis('specials')
const experimentals = {}
for (const [k, x] of Object.entries(specials)) {
  if (!x.components) continue
  const theirs = recipe(x.components, k)
  const almanac = almanacRecipe(k)
  if (almanac && !sameRecipe(almanac, theirs)) console.log(`${k}: Almanac recipe ${JSON.stringify(almanac)} replaces coriolis ${JSON.stringify(theirs)}`)
  experimentals[k] = { name: x.name, cost: almanac && !sameRecipe(almanac, theirs) ? almanac : theirs }
}
// Which experimentals each blueprint's modules accept, from coriolis' per-module lists.
const coriolisModules = await coriolis('modules')
const accepts = {}
for (const m of Object.values(coriolisModules)) {
  for (const b of Object.keys(m.blueprints ?? {})) {
    accepts[b] ??= new Set()
    for (const x of m.specials ?? []) if (experimentals[x]) accepts[b].add(x)
  }
}
const coriolisBlueprints = await coriolis('blueprints')
const blueprints = {}
for (const [k, b] of Object.entries(coriolisBlueprints)) {
  if (k !== b.fdname) continue // coriolis-only variants (MC_Overcharged): the journal never names them
  const grades = {}
  for (const [g, v] of Object.entries(b.grades)) grades[g] = recipe(v.components, `${k} G${g}`)
  // One entry per name: coriolis lists Plasma Slug twice with the same recipe.
  const x = [...(accepts[k] ?? [])].filter((id, i, all) => all.findIndex((o) => experimentals[o].name === experimentals[id].name) === i)
  blueprints[k] = {
    name: titleCase(b.name),
    module: GROUP[k] ?? b.modulename[0].replace('mainentance', 'maintenance'),
    grades,
    x: x.length ? x : undefined
  }
}
// Blueprints coriolis-data doesn't have, from Almanac-Core: the Operations recipes, most of them for
// one Mercenary module and paid partly in Merc Coin, and Anti-Guardian Zone Resistance. Their names
// read "Module — Recipe"; the few without a module part are named here, so an unknown one stops the build.
// Keys coriolis-data has as variants (MC_Overcharged) stay out: the game writes Weapon_Overcharged.
const ALMANAC_MODULE = {
  BeamLaser_ThermalPlasmaConversion: 'Beam laser',
  BurstLaser_ThermalPlasmaConversion: 'Burst laser',
  PulseLaser_ThermalPlasmaConversion: 'Pulse laser',
  GuardianModule_Sturdy: 'Guardian modules and weapons'
}
const groups = new Map(Object.values(blueprints).map((b) => [b.module.toLowerCase(), b.module]))
const sentence = (s) => groups.get(s.toLowerCase()) ?? s[0].toUpperCase() + s.slice(1).toLowerCase()
// The module a Mercenary recipe is for, from its key: S5C1 is a 5E, Small a small mount.
function variant(k) {
  const sc = /S(\d)C(\d)_/.exec(k)
  if (sc) return ` (${sc[1]}${'EDCBA'[Number(sc[2]) - 1]})`
  const mount = /(Small|Medium|Large|Huge)_/.exec(k)
  return mount ? ` (${mount[1].toLowerCase()})` : ''
}
for (const [k, b] of Object.entries(ALMANAC_BLUEPRINTS)) {
  if (blueprints[k] || coriolisBlueprints[k]) continue
  const [moduleName, recipeName] = b.name.includes(' — ') ? b.name.split(' — ') : [ALMANAC_MODULE[k], b.name]
  if (!moduleName) throw new Error(`${k}: add its module to ALMANAC_MODULE`)
  const grades = {}
  for (const [g, list] of Object.entries(BLUEPRINT_COSTS[k] ?? {})) grades[g] = almanacCost(list, `${k} G${g}`)
  if (!Object.keys(grades).length) throw new Error(`${k}: no Almanac costs`)
  blueprints[k] = { name: titleCase(recipeName) + variant(k), module: sentence(moduleName), grades, coins: BLUEPRINT_MERC_COIN_COSTS[k] }
  console.log(`${k}: added from Almanac as ${blueprints[k].module} / ${blueprints[k].name}`)
}
await save('blueprints', blueprints)
await save('experimentals', experimentals)

const modules = {}
for (const r of await table('outfitting')) {
  const key = r.symbol.toLowerCase()
  if (r.category === 'mercgear' || modules[key]) continue
  modules[key] = { name: r.name, cat: r.category, cls: r.class, rating: r.rating, mount: r.mount || undefined }
}
await save('modules', modules)

// Which engineer offers which blueprint up to which grade, per coriolis module type: the lists differ
// per type (Efficient has other engineers on lasers than on plasma accelerators). Shape:
// engineers[name][type][blueprint] = highest grade. A type's name is the FDevIDs name of the first
// module in its coriolis file; an unknown type, blueprint or symbol stops the build.
const ENGINEER_NAMES = {
  'Felicty Farseer': 'Felicity Farseer', // typo upstream
  'Tod "The Blaster" McQuinn': "Tod 'The Blaster' McQuinn" // the journal's spelling
}
const TYPE_NAMES = { bh: 'Bulkheads' } // bulkheads live in coriolis' ship files, not a module file
const moduleFiles = Object.fromEntries(
  [...(await coriolisRaw('modules/index.js')).matchAll(/(\w+): require\('\.\/([\w/]+?)(?:\.json)?'\)/g)].map((m) => [m[1], m[2]]))
const engineers = {}
const moduleTypes = {}
for (const [type, m] of Object.entries(coriolisModules)) {
  if (!Object.keys(m.blueprints ?? {}).length) continue
  let name = TYPE_NAMES[type]
  if (!name) {
    if (!moduleFiles[type]) throw new Error(`module type ${type}: no file in modules/index.js`)
    const list = JSON.parse(await coriolisRaw(`modules/${moduleFiles[type]}.json`))[type]
    const sym = (Array.isArray(list) ? list : Object.values(list ?? {}))[0]?.symbol
    name = modules[sym?.toLowerCase()]?.name
    if (!name) throw new Error(`module type ${type}: no FDevIDs name for ${sym}`)
  }
  // One entry per experimental name, as for blueprints above.
  const x = (m.specials ?? []).filter((id, i, all) => experimentals[id] && all.findIndex((o) => experimentals[o]?.name === experimentals[id].name) === i)
  moduleTypes[type] = { name, x: x.length ? x : undefined }
  for (const [k, v] of Object.entries(m.blueprints)) {
    const bp = coriolisBlueprints[k]?.fdname // coriolis-only variants (MC_Overcharged) map to the journal's name
    if (!blueprints[bp]) throw new Error(`${type}: unknown blueprint ${k}`)
    for (const [g, gv] of Object.entries(v.grades ?? {})) {
      for (const raw of gv.engineers ?? []) {
        const offers = ((engineers[ENGINEER_NAMES[raw] ?? raw] ??= {})[type] ??= {})
        offers[bp] = Math.max(offers[bp] ?? 0, Number(g))
      }
    }
  }
}
await save('engineers', engineers)
await save('moduletypes', moduleTypes)

const ships = {}
for (const r of await table('shipyard')) ships[r.symbol.toLowerCase()] = r.name
await save('ships', ships)

const commodities = {}
for (const r of await table('commodity')) commodities[r.symbol.toLowerCase()] = { name: r.name, cat: r.category }
fillFromAlmanac('commodities', commodities, ALL_COMMODITIES, (c) => ({ name: c.name, cat: c.category }))
// rare: sold at one station only, worth more the farther from it you sell.
for (const c of ALL_COMMODITIES) if (c.rare) commodities[c.symbol.toLowerCase()].rare = true
await save('commodities', commodities)

const micro = {}
for (const r of await table('microresources')) micro[r.symbol.toLowerCase()] = { name: r['English name'], cat: r.category }
fillFromAlmanac('microresources', micro, ALL_MICRO_RESOURCES, (m) => ({ name: m.name, cat: capital(m.category) }))
await save('microresources', micro)
