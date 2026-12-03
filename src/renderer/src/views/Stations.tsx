import { useState } from 'react'
import type { CommanderState, Station } from '@shared/types'
import { Empty, ExtLinks, Fig, Panel } from '../components/ui'
import { ago, dateTime, num } from '../format'

const TYPES: Record<string, string> = {
  Coriolis: 'Coriolis starport',
  Orbis: 'Orbis starport',
  Ocellus: 'Ocellus starport',
  Bernal: 'Ocellus starport',
  Dodec: 'Dodec starport',
  AsteroidBase: 'Asteroid base',
  Outpost: 'Outpost',
  CraterOutpost: 'Planetary outpost',
  CraterPort: 'Planetary port',
  SurfaceStation: 'Planetary port',
  OnFootSettlement: 'Settlement',
  FleetCarrier: 'Fleet carrier',
  MegaShip: 'Megaship',
  SpaceConstructionDepot: 'Construction site',
  PlanetaryConstructionDepot: 'Construction site'
}

/** Station services worth a chip, in display order. Plumbing like "dock" or "stationMenu" is left out. */
const SERVICES: [string, string][] = [
  ['commodities', 'Market'],
  ['outfitting', 'Outfitting'],
  ['shipyard', 'Shipyard'],
  ['refuel', 'Refuel'],
  ['repair', 'Repair'],
  ['rearm', 'Rearm'],
  ['engineer', 'Engineer'],
  ['blackmarket', 'Black market'],
  ['materialtrader', 'Material trader'],
  ['techBroker', 'Tech broker'],
  ['tuning', 'Workshop'],
  ['missions', 'Missions'],
  ['contacts', 'Contacts'],
  ['facilitator', 'Interstellar factors'],
  ['searchrescue', 'Search & rescue'],
  ['exploration', 'Universal Cartographics'],
  ['crewlounge', 'Crew lounge'],
  ['powerplay', 'Powerplay'],
  ['shop', 'Pioneer supplies'],
  ['pioneersupplies', 'Pioneer supplies'],
  ['apexinterstellar', 'Apex'],
  ['frontlinesolutions', 'Frontline Solutions'],
  ['vistagenomics', 'Vista Genomics'],
  ['bartender', 'Bar'],
  ['registeringcolonisation', 'Colonisation'],
  ['carriermanagement', 'Carrier management'],
  ['carrierfuel', 'Tritium depot']
]

export const stationType = (t?: string): string => (t ? TYPES[t] ?? t.replace(/([a-z])([A-Z])/g, '$1 $2') : 'Station')

export function serviceLabels(list: string[]): string[] {
  const have = new Set(list.map((x) => x.toLowerCase()))
  const out: string[] = []
  for (const [k, label] of SERVICES) if (have.has(k.toLowerCase()) && !out.includes(label)) out.push(label)
  return out
}

const PAD: Record<string, string> = { L: 'Large', M: 'Medium', S: 'Small' }
const PAGE = 15
const times = (n: number) => `${num(n)} time${n === 1 ? '' : 's'}`

function heading(list: Station[]): string {
  if (!list.length) return 'No dockings recorded yet'
  const byDocks = [...list].sort((a, b) => b.docks - a.docks)
  const [top, next] = byDocks
  if (top.docks > 1 && (!next || top.docks > next.docks)) return `You dock at ${top.name} more than anywhere else (${times(top.docks)})`
  if (top.docks > 1 && next) return `${top.name} and ${next.name} are your most-used stations (${num(top.docks)} docks each)`
  const systems = new Set(list.map((x) => x.system).filter(Boolean)).size
  return `You've docked at ${num(list.length)} station${list.length === 1 ? '' : 's'}${systems ? ` across ${num(systems)} system${systems === 1 ? '' : 's'}` : ''}`
}

export default function Stations({ s, now }: { s: CommanderState; now: number }) {
  const [q, setQ] = useState('')
  const [page, setPage] = useState(0)
  const list = Object.values(s.stations).sort((a, b) => Date.parse(b.lastDocked) - Date.parse(a.lastDocked))
  if (!list.length) {
    return (
      <>
        <h2 className="title">{heading(list)}</h2>
        <Empty>Dock somewhere and the station shows up here, with links to Inara and Spansh for its market and outfitting.</Empty>
      </>
    )
  }

  const L = s.location
  const here = L.docked && L.marketId != null ? s.stations[String(L.marketId)] : undefined
  const cur = here ?? list[0]
  const rest = list.filter((x) => x !== cur)
  const t = q.trim().toLowerCase()
  const shown = rest.filter((x) => !t || [x.name, x.system, x.faction, x.economy, stationType(x.type)].some((v) => v?.toLowerCase().includes(t)))
  const pages = Math.max(1, Math.ceil(shown.length / PAGE))
  const pg = Math.min(page, pages - 1)
  const visible = shown.slice(pg * PAGE, pg * PAGE + PAGE)
  const systems = new Set(list.map((x) => x.system).filter(Boolean)).size
  const docks = list.reduce((a, x) => a + x.docks, 0)
  const chips = serviceLabels(cur.services)

  const facts: [string, string | undefined][] = [
    ['Faction', cur.faction],
    ['Economy', cur.economy],
    ['Government', cur.government],
    ['Allegiance', cur.allegiance],
    ['From star', cur.distanceLs != null ? `${num(cur.distanceLs)} ls` : undefined],
    ['Largest pad', cur.pad ? PAD[cur.pad] : undefined],
    ['Docked', `${times(cur.docks)} · first ${dateTime(cur.firstDocked)}`]
  ]

  return (
    <>
      <h2 className="title">{heading(list)}</h2>
      <div className="stn-top mb">
        <Panel className="stn-cur" title={<span className="tag big">{here ? 'Docked now' : 'Last docked'}</span>} aside={<span className="dim sm">{here ? `Since ${dateTime(cur.lastDocked)}` : ago(cur.lastDocked, now)}</span>}>
          <h2 className="sys">{cur.name}</h2>
          <p className="where">
            {stationType(cur.type)}{cur.system ? <> in <b>{cur.system}</b></> : null}
          </p>
          <div className="stn-links">
            <span className="dim sm">Station</span><ExtLinks name={cur.name} kind="station" />
            {cur.system ? <><span className="dim sm">System</span><ExtLinks name={cur.system} kind="system" /></> : null}
          </div>
          {chips.length ? <div className="chips" aria-label="Services">{chips.map((c) => <span key={c} className="chip info">{c}</span>)}</div> : null}
          <dl className="ro facts">
            {facts.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>
        </Panel>
        <Panel className="stn-figs">
          <div className="tiles">
            <Fig value={num(list.length)} label="Stations" />
            <Fig value={num(systems)} label="Systems" />
            <Fig value={num(docks)} label="Dockings" />
          </div>
        </Panel>
      </div>

      {rest.length ? (
        <>
          <div className="sh">
            <h3>Earlier stations</h3>
            <label className="search">
              Filter by station, system, faction or type
              <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(0) }} placeholder="Filter stations" autoComplete="off" />
            </label>
          </div>
          <Panel className="scroll">
            {shown.length ? (
              <table className="stations">
                <thead><tr><th>Station</th><th>System</th><th>Last docked</th><th className="r">Docks</th><th className="r">From star</th><th>Pad</th></tr></thead>
                <tbody>
                  {visible.map((x) => (
                    <tr key={x.marketId}>
                      <td>
                        <b>{x.name}</b>
                        <div className="dim sm">{[stationType(x.type), x.faction].filter(Boolean).join(' · ')}</div>
                        <ExtLinks name={x.name} kind="station" className="sm" />
                      </td>
                      <td>
                        {x.system ? <>{x.system}<div><ExtLinks name={x.system} kind="system" className="sm" /></div></> : <span className="dim">–</span>}
                      </td>
                      <td className="nowrap">{ago(x.lastDocked, now)}<div className="dim sm">{dateTime(x.lastDocked)}</div></td>
                      <td className="r"><b className="fig">{num(x.docks)}</b></td>
                      <td className="r nowrap">{x.distanceLs != null ? `${num(x.distanceLs)} ls` : '–'}</td>
                      <td>{x.pad ?? '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <Empty>No station matches “{q}”.</Empty>}
          </Panel>
          {pages > 1 ? (
            <nav className="pager" aria-label="Station pages">
              <button className="btn sm" onClick={() => setPage(pg - 1)} disabled={pg === 0}>Newer</button>
              <span className="dim sm">Page {pg + 1} of {pages} · {num(shown.length)} stations</span>
              <button className="btn sm" onClick={() => setPage(pg + 1)} disabled={pg >= pages - 1}>Older</button>
            </nav>
          ) : null}
        </>
      ) : null}
      <p className="cap">Built from the Docked events in your journals. Market prices, outfitting and shipyard stock live on Inara and Spansh; the links open there in your browser.</p>
    </>
  )
}
