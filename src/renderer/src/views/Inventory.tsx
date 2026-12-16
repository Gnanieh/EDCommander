import { useMemo, useState } from 'react'
import type { CommanderState, InvItem, MaterialType } from '@shared/types'
import { MATERIALS, MATERIAL_CAP, blueprintName, isRareCommodity } from '@shared/names'
import { Bar, Empty, Fig, Panel, Pips } from '../components/ui'
import { ago, credits, duration, num, pct } from '../format'
import Trader from './Trader'

const SUBS: [string, string][] = [
  ['materials', 'Materials'],
  ['cargo', 'Cargo'],
  ['locker', 'Ship locker'],
  ['modules', 'Stored modules'],
  ['trader', 'Material trader']
]

export default function Inventory({ s, sub }: { s: CommanderState; sub: string }) {
  const lockerCount = [...s.locker.items, ...s.locker.components, ...s.locker.consumables, ...s.locker.data].reduce((a, b) => a + b.count, 0)
  const counts: Record<string, string> = {
    materials: num(Object.values(s.materials).reduce((a, t) => a + Object.values(t).reduce((x, y) => x + y, 0), 0)),
    cargo: `${s.cargo.count} t`,
    locker: num(lockerCount),
    modules: num(s.storedModules.length)
  }
  return (
    <>
      <div className="subnav" role="tablist">
        {SUBS.map(([id, label]) => (
          <a key={id} role="tab" aria-selected={sub === id} href={id === 'materials' ? '#inventory' : `#inventory-${id}`} className={sub === id ? 'on' : ''}>
            {label} <span className="cnt">{counts[id]}</span>
          </a>
        ))}
      </div>
      {sub === 'cargo' ? <Cargo s={s} /> : sub === 'locker' ? <Locker s={s} /> : sub === 'modules' ? <Modules s={s} /> : sub === 'trader' ? <Trader s={s} /> : <Materials s={s} />}
    </>
  )
}

const TYPES: MaterialType[] = ['Raw', 'Manufactured', 'Encoded']

function Materials({ s }: { s: CommanderState }) {
  const [q, setQ] = useState('')
  const [held, setHeld] = useState(false)
  const t = q.trim().toLowerCase()

  const cols = useMemo(() => TYPES.map((type) => {
    const have = s.materials[type]
    const keys = new Set([...Object.keys(MATERIALS).filter((k) => MATERIALS[k].type === type), ...Object.keys(have)])
    const rows = [...keys].map((k) => {
      const info = MATERIALS[k]
      const grade = info?.grade ?? 0
      return { k, name: info?.name ?? s.materialLabels[k] ?? k, grade, count: have[k] ?? 0, cap: MATERIAL_CAP[grade] ?? 0 }
    })
    const total = rows.reduce((a, r) => a + r.count, 0)
    const near = rows.filter((r) => r.cap && r.count >= r.cap * 0.9)
    const shown = rows.filter((r) => (!held || r.count > 0) && (!t || r.name.toLowerCase().includes(t)))
    return { type, total, near, shown, kinds: rows.filter((r) => r.count > 0).length }
  }), [s.materials, s.materialLabels, held, t])

  const nearAll = cols.flatMap((c) => c.near)

  return (
    <>
      <div className="sh">
        <h2 className="title nomb">
          {nearAll.length ? `${nearAll.length} material${nearAll.length === 1 ? ' is' : 's are'} at or near the cap` : 'No material is near its cap'}
        </h2>
        <div className="controls">
          <input id="mat-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search materials" autoComplete="off" aria-label="Search materials" />
          <label className="check"><input id="mat-held" type="checkbox" checked={held} onChange={(e) => setHeld(e.target.checked)} /> Held only</label>
        </div>
      </div>
      {nearAll.length ? <p className="cap">Near cap: {nearAll.map((r) => `${r.name} ${r.count}/${r.cap}`).join(', ')}. Trade some down or spend them before you pick up more.</p> : null}
      <div className="grid3">
        {cols.map((c) => (
          <Panel key={c.type} title={c.type} aside={<span className="dim sm">{num(c.total)} held · {c.kinds} kinds</span>}>
            {[1, 2, 3, 4, 5].map((g) => {
              const rows = c.shown.filter((r) => r.grade === g).sort((a, b) => a.name.localeCompare(b.name))
              if (!rows.length) return null
              return (
                <div key={g} className="mgrp">
                  <h4><Pips n={g} /> Grade {g} <span className="dim">· cap {MATERIAL_CAP[g]}</span></h4>
                  {rows.map((r) => {
                    const p = pct(r.count, r.cap)
                    return (
                      <div key={r.k} className={`mat ${r.count === 0 ? 'zero' : ''}`}>
                        <span className="mn">{r.name}</span>
                        <Bar value={p} tone={p >= 90 ? 'orange' : 'blue'} label={r.name} />
                        <b>{r.count}</b>
                      </div>
                    )
                  })}
                </div>
              )
            })}
            {!c.shown.length ? <Empty>Nothing matches.</Empty> : null}
          </Panel>
        ))}
      </div>
    </>
  )
}

function Cargo({ s }: { s: CommanderState }) {
  const cur = s.currentShipId != null ? s.ships[String(s.currentShipId)] : undefined
  const cap = cur?.cargoCap ?? 0
  const items = [...s.cargo.items].sort((a, b) => b.count - a.count)
  return (
    <>
      <div className="sh">
        <h2 className="title nomb">{s.cargo.count} of {cap} t used</h2>
        <div className="figs">
          <Fig value={`${Math.max(0, cap - s.cargo.count)} t`} label="Free" />
          <Fig value={num(items.filter((i) => i.stolen).reduce((a, b) => a + (b.stolen ?? 0), 0))} label="Stolen" />
          <Fig value={num(items.filter((i) => i.mission).reduce((a, b) => a + b.count, 0))} label="Mission cargo" />
        </div>
      </div>
      <Bar value={pct(s.cargo.count, cap)} tone="blue" label="Cargo used" />
      <Panel className="mt" aside={s.cargo.at ? <span className="dim sm">Updated {ago(s.cargo.at)}</span> : null}>
        {items.length ? <InvTable items={items} unit="t" /> : <Empty>The hold is empty.</Empty>}
      </Panel>
    </>
  )
}

function Locker({ s }: { s: CommanderState }) {
  const groups: [string, InvItem[]][] = [
    ['Goods', s.locker.items],
    ['Assets', s.locker.components],
    ['Consumables', s.locker.consumables],
    ['Data', s.locker.data]
  ]
  const bp = [...s.backpack.items, ...s.backpack.components, ...s.backpack.consumables, ...s.backpack.data]
  return (
    <>
      <h2 className="title">Ship locker</h2>
      <div className="grid2">
        {groups.map(([label, items]) => (
          <Panel key={label} title={label} aside={<span className="dim sm">{num(items.reduce((a, b) => a + b.count, 0))} items</span>}>
            {items.length ? <InvTable items={[...items].sort((a, b) => a.label.localeCompare(b.label))} /> : <Empty>None.</Empty>}
          </Panel>
        ))}
      </div>
      {bp.length ? (
        <Panel className="mt" title="Backpack" aside={s.backpack.at ? <span className="dim sm">Updated {ago(s.backpack.at)}</span> : null}>
          <InvTable items={bp} />
        </Panel>
      ) : null}
      {s.locker.at ? <p className="cap">Locker updated {ago(s.locker.at)}.</p> : null}
    </>
  )
}

function InvTable({ items, unit }: { items: InvItem[]; unit?: string }) {
  return (
    <table className="inv">
      <tbody>
        {items.map((i, n) => (
          <tr key={i.name + n}>
            <td>
              {i.label}
              {isRareCommodity(i.name) ? <span className="chip warn tiny" title="Sells for more the farther you take it from the one station that sells it">Rare</span> : null}
              {i.mission ? <span className="chip info tiny">Mission</span> : null}
              {i.stolen ? <span className="chip bad tiny">Stolen {i.stolen}</span> : null}
            </td>
            <td className="r nowrap"><b>{num(i.count)}</b>{unit ? ` ${unit}` : ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Modules({ s }: { s: CommanderState }) {
  const [q, setQ] = useState('')
  const t = q.trim().toLowerCase()
  const rows = s.storedModules
    .filter((m) => !t || m.label.toLowerCase().includes(t) || (m.system ?? '').toLowerCase().includes(t) || (m.blueprint ?? '').toLowerCase().includes(t))
    .sort((a, b) => (a.system ?? '').localeCompare(b.system ?? '') || a.label.localeCompare(b.label))
  const value = s.storedModules.reduce((a, m) => a + (m.buyPrice ?? 0), 0)
  const engineered = s.storedModules.filter((m) => m.blueprint).length
  return (
    <>
      <div className="sh">
        <h2 className="title nomb">{s.storedModules.length} stored modules, {credits(value)}</h2>
        <input id="mod-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search module or system" autoComplete="off" aria-label="Search stored modules" />
      </div>
      <p className="cap">{engineered} engineered. {s.storedModulesAt ? `List as of your last outfitting visit, ${ago(s.storedModulesAt)}.` : 'Open outfitting at any station to record this list.'}</p>
      <Panel className="scroll">
        {rows.length ? (
          <table>
            <thead><tr><th>Module</th><th>Engineering</th><th>Stored at</th><th className="r">Transfer</th><th className="r">Value</th></tr></thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.storageSlot}>
                  <td>{m.label}{m.hot ? <span className="chip bad tiny">Hot</span> : null}{m.inTransit ? <span className="chip info tiny">In transit</span> : null}</td>
                  <td>{m.blueprint ? <span className="eng"><Pips n={m.level ?? 0} />{blueprintName(m.blueprint)} G{m.level}</span> : <span className="none">–</span>}</td>
                  <td>{m.system ?? '–'}</td>
                  <td className="r nowrap">{m.transferCost ? `${credits(m.transferCost)} · ${duration(m.transferTime)}` : '–'}</td>
                  <td className="r nowrap">{credits(m.buyPrice)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty>{s.storedModules.length ? 'Nothing matches.' : 'No stored modules recorded.'}</Empty>}
      </Panel>
    </>
  )
}
