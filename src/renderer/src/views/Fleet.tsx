import { useMemo, useState } from 'react'
import type { CommanderState, Ship, ShipModule } from '@shared/types'
import { isCosmetic, moduleName, prettify, shipName, slotInfo, type SlotGroup } from '@shared/names'
import { isInTransit } from '@shared/status'
import { Bar, EngTag, Empty, Fig, Panel } from '../components/ui'
import { ago, credits, dateTime, num } from '../format'

const realModules = (sh: Ship) => sh.modules.filter((m) => !isCosmetic(m.item))
const shipLabel = (sh: Ship) => sh.name || shipName(sh.type)
const where = (s: CommanderState, sh: Ship) =>
  sh.id === s.currentShipId && !s.location.taxi ? `With you${s.location.system ? `, ${s.location.station ?? s.location.system}` : ''}`
    : isInTransit(sh) ? `In transit to ${sh.system ?? '?'}`
      : [sh.station, sh.system].filter(Boolean).join(', ') || 'Location unknown'

export default function Fleet({ s }: { s: CommanderState }) {
  const [q, setQ] = useState('')
  const ships = Object.values(s.ships).sort((a, b) => (a.id === s.currentShipId ? -1 : b.id === s.currentShipId ? 1 : (b.hullValue ?? 0) + (b.modulesValue ?? 0) - (a.hullValue ?? 0) - (a.modulesValue ?? 0)))
  const total = ships.reduce((a, sh) => a + (sh.hullValue ?? sh.value ?? 0) + (sh.modulesValue ?? 0), 0)

  const hits = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (t.length < 2) return []
    return ships.flatMap((sh) => realModules(sh)
      .map((m) => ({ sh, m, name: moduleName(m.item) }))
      .filter(({ m, name }) => name.toLowerCase().includes(t) || (m.eng && m.eng.blueprint.toLowerCase().includes(t))))
  }, [q, ships])

  return (
    <>
      <div className="sh">
        <h2 className="title">Fleet: {ships.length} ships, {credits(total)} value</h2>
        <label className="search">
          <span>Find a module across ships</span>
          <input id="fleet-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. scoop, shield, railgun" autoComplete="off" />
        </label>
      </div>
      {q.trim().length >= 2 ? (
        <Panel title={`${hits.length} match${hits.length === 1 ? '' : 'es'}`} className="hitsp">
          {hits.length ? hits.map(({ sh, m, name }) => (
            <div className="hit" key={`${sh.id}-${m.slot}`}>
              <a href={`#ship-${sh.id}`}>{shipLabel(sh)}</a>
              <span className="dim">{slotInfo(m.slot).label}</span>
              <span>{name}</span>
              <EngTag eng={m.eng} />
            </div>
          )) : <Empty>No module matches that.</Empty>}
        </Panel>
      ) : null}
      <div className="cards">
        {ships.map((sh) => {
          const mods = realModules(sh)
          return (
            <a className={`card ${sh.id === s.currentShipId ? 'cur' : ''}`} href={`#ship-${sh.id}`} key={sh.id}>
              <h3>{shipLabel(sh)}</h3>
              <p>{sh.name ? shipName(sh.type) + ' · ' : ''}{sh.ident || 'No ident'}{sh.id === s.currentShipId ? ' · current ship' : ''}</p>
              <div className="k">
                <Fig value={sh.maxJump ? `${sh.maxJump.toFixed(1)} LY` : '–'} label="Max jump" />
                <Fig value={sh.cargoCap != null ? `${sh.cargoCap} t` : '–'} label="Cargo" />
                <Fig value={credits(sh.rebuy)} label="Rebuy" />
              </div>
              <p>{where(s, sh)}{mods.length ? ` · ${mods.filter((m) => m.eng).length} of ${mods.length} modules engineered` : ' · loadout not seen yet'}</p>
            </a>
          )
        })}
      </div>
      {s.soldShips.length ? <p className="cap">Sold: {s.soldShips.map((x) => `${shipName(x.type)} (${dateTime(x.at)})`).join(', ')}.</p> : null}
    </>
  )
}

const GROUPS: SlotGroup[] = ['Hardpoints', 'Utility', 'Core', 'Optional', 'Military']

function pctChange(v: number, o: number): string {
  if (!o) return ''
  const p = ((v - o) / Math.abs(o)) * 100
  return `${p > 0 ? '+' : ''}${p.toFixed(1)}%`
}

function ModuleRow({ m }: { m: ShipModule }) {
  const info = slotInfo(m.slot)
  const body = (
    <>
      <span className="sl">{info.label}</span>
      <span className="mn">{moduleName(m.item)}{!m.on ? <span className="chip warn tiny">Off</span> : null}</span>
      <EngTag eng={m.eng} />
      <span className="hp" title="Module health">{m.health != null && m.health < 0.995 ? `${Math.round(m.health * 100)}%` : ''}</span>
    </>
  )
  if (!m.eng?.modifiers.length) return <div className="mod">{body}</div>
  return (
    <details className="mod-d">
      <summary className="mod">{body}</summary>
      <table className="mods">
        <thead><tr><th>Stat</th><th className="r">Base</th><th className="r">Now</th><th className="r">Change</th></tr></thead>
        <tbody>
          {m.eng.modifiers.map((x) => {
            const better = x.lessIsGood ? x.value < x.original : x.value > x.original
            return (
              <tr key={x.label}>
                <td>{prettify(x.label)}</td>
                <td className="r">{num(x.original, 2)}</td>
                <td className="r">{num(x.value, 2)}</td>
                <td className={`r ${better ? 'good' : 'bad'}`}>{pctChange(x.value, x.original)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </details>
  )
}

export function ShipDetail({ s, id }: { s: CommanderState; id: string }) {
  const ships = Object.values(s.ships)
  const i = ships.findIndex((x) => String(x.id) === id)
  if (i < 0) return <Empty>That ship isn't in your fleet any more. <a href="#ships">Back to fleet</a></Empty>
  const sh = ships[i]
  const prev = ships[(i + ships.length - 1) % ships.length]
  const next = ships[(i + 1) % ships.length]
  const mods = realModules(sh)

  return (
    <>
      <p className="crumb"><a href="#ships">Fleet</a> / {shipLabel(sh)}</p>
      <div className="sh">
        <div>
          <h2 className="title nomb">{shipLabel(sh)}</h2>
          <p className="dim">{sh.name ? shipName(sh.type) + ' · ' : ''}{sh.ident ? <span className="tag">{sh.ident}</span> : null} {where(s, sh)}</p>
        </div>
        <div className="figs">
          <Fig value={sh.maxJump ? `${sh.maxJump.toFixed(2)} LY` : '–'} label="Max jump" />
          <Fig value={sh.cargoCap != null ? `${sh.cargoCap} t` : '–'} label="Cargo" />
          <Fig value={sh.fuelMain != null ? `${sh.fuelMain} t` : '–'} label="Fuel" />
          <Fig value={sh.unladenMass ? `${num(sh.unladenMass, 1)} t` : '–'} label="Unladen mass" />
          <Fig value={credits(sh.rebuy)} label="Rebuy" />
          <Fig value={credits((sh.hullValue ?? 0) + (sh.modulesValue ?? 0) || sh.value)} label="Value" />
        </div>
      </div>
      {sh.hullHealth != null && sh.hullHealth < 1 ? (
        <div className="hullwarn"><span>Hull {Math.round(sh.hullHealth * 100)}%</span><Bar value={sh.hullHealth * 100} tone="red" label="Hull" /></div>
      ) : null}
      <Panel
        aside={sh.loadoutAt ? (
          <span className="qaside">
            <span className="dim sm">Loadout as of {dateTime(sh.loadoutAt)} ({ago(sh.loadoutAt)})</span>
            <a className="btn sm" href={`#ships-planner-${sh.id}`}>Plan a refit</a>
          </span>
        ) : null}
      >
        {mods.length ? GROUPS.map((g) => {
          const rows = mods.filter((m) => slotInfo(m.slot).group === g).sort((a, b) => slotInfo(a.slot).order - slotInfo(b.slot).order)
          if (!rows.length) return null
          return (
            <div className="grp" key={g}>
              <h3>{g}</h3>
              {rows.map((m) => <ModuleRow key={m.slot} m={m} />)}
            </div>
          )
        }) : <Empty>No loadout recorded for this ship yet. Switch to it in game once and it fills in.</Empty>}
        {mods.some((m) => m.eng?.modifiers.length) ? <p className="cap">Click an engineered module to see its stat changes.</p> : null}
      </Panel>
      {ships.length > 1 ? (
        <div className="pn">
          <a className="btn" href={`#ship-${prev.id}`}>← {shipLabel(prev)}</a>
          <a className="btn" href={`#ship-${next.id}`}>{shipLabel(next)} →</a>
        </div>
      ) : null}
    </>
  )
}
