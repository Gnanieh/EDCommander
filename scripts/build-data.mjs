// Rebuilds src/shared/data/*.json from EDCD's FDevIDs reference tables.
// Run with: npm run data
import { writeFile } from 'node:fs/promises'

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
  materials[r.symbol.toLowerCase()] = { name: r.name, type: r.type, grade: Number(r.rarity) }
}
await save('materials', materials)

const modules = {}
for (const r of await table('outfitting')) {
  const key = r.symbol.toLowerCase()
  if (r.category === 'mercgear' || modules[key]) continue
  modules[key] = { name: r.name, cat: r.category, cls: r.class, rating: r.rating, mount: r.mount || undefined }
}
await save('modules', modules)

const ships = {}
for (const r of await table('shipyard')) ships[r.symbol.toLowerCase()] = r.name
await save('ships', ships)

const commodities = {}
for (const r of await table('commodity')) commodities[r.symbol.toLowerCase()] = { name: r.name, cat: r.category }
await save('commodities', commodities)

const micro = {}
for (const r of await table('microresources')) micro[r.symbol.toLowerCase()] = { name: r['English name'], cat: r.category }
await save('microresources', micro)
