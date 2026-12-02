import { useEffect, useRef, useState } from 'react'
import type { CommanderState } from '@shared/types'
import { Empty, Fig, Panel } from '../components/ui'
import { credits, duration, num } from '../format'

type Stats = Record<string, Record<string, number | string>>
const g = (st: Stats | undefined, sec: string, key: string): number => {
  const v = st?.[sec]?.[key]
  return typeof v === 'number' ? v : 0
}

export default function Career({ s }: { s: CommanderState }) {
  const st = s.statistics as Stats | undefined
  if (!st) return <Empty>No career statistics yet. They're written each time you log in.</Empty>

  const earn = ([
    ['Assassinations', g(st, 'Combat', 'Assassination_Profits')],
    ['Bounties', g(st, 'Combat', 'Bounty_Hunting_Profit')],
    ['Combat bonds', g(st, 'Combat', 'Combat_Bond_Profits')],
    ['Exploration data', g(st, 'Exploration', 'Exploration_Profits')],
    ['Organic data', g(st, 'Exobiology', 'Organic_Data_Profits')],
    ['Trading', g(st, 'Trading', 'Market_Profits')],
    ['Mining', g(st, 'Mining', 'Mining_Profits')],
    ['Smuggling', g(st, 'Smuggling', 'Black_Markets_Profits')],
    ['Search and rescue', g(st, 'Search_And_Rescue', 'SearchRescue_Profit')],
    ['Multicrew', g(st, 'Multicrew', 'Multicrew_Credits_Total')]
  ] as [string, number][]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])
  const top = earn[0]
  const rest = earn.slice(1).reduce((a, [, v]) => a + v, 0)
  const max = top?.[1] ?? 1
  const title = !top ? 'Career' : top[1] > rest ? `${top[0]} earned more than everything else combined` : `${top[0]} is your biggest earner`

  const visits = Object.entries(s.systems).sort((a, b) => b[1][3] - a[1][3])

  return (
    <>
      <h2 className="title">{title}</h2>
      <div className="grid2">
        <Panel title="Earnings by activity">
          {earn.map(([k, v], i) => (
            <div className="hbar" key={k}>
              <span>{k}</span>
              <div className="t"><i className={i ? 'q' : ''} style={{ width: `${Math.max((v / max) * 100, 0.6)}%` }} /></div>
              <b>{credits(v)}</b>
            </div>
          ))}
          {top ? <p className="cap">{top[0]} paid {credits(top[1])}; the other {earn.length - 1} activities total {credits(rest)}.</p> : null}
        </Panel>
        <Panel title="Logbook">
          <div className="tiles">
            <Fig value={num(g(st, 'Exploration', 'Systems_Visited'))} label="Systems visited" />
            <Fig value={num(g(st, 'Exploration', 'Total_Hyperspace_Jumps'))} label="Jumps" />
            <Fig value={`${num(g(st, 'Exploration', 'Total_Hyperspace_Distance'))} LY`} label="Distance" />
            <Fig value={num(g(st, 'Exploration', 'Planets_Scanned_To_Level_3'))} label="Bodies scanned" />
            <Fig value={num(g(st, 'Combat', 'Bounties_Claimed'))} label="Bounties claimed" />
            <Fig value={num(g(st, 'Combat', 'Combat_Bonds'))} label="Combat bonds" />
            <Fig value={num(g(st, 'Passengers', 'Passengers_Missions_Delivered'))} label="Passenger missions" />
            <Fig value={num(g(st, 'Mining', 'Materials_Collected'))} label="Materials collected" />
            <Fig value={num(g(st, 'Crafting', 'Recipes_Generated'))} label="Blueprints rolled" />
            <Fig value={num(g(st, 'Bank_Account', 'Insurance_Claims'))} label="Insurance claims" />
            <Fig value={credits(g(st, 'Bank_Account', 'Current_Wealth'))} label="Total assets" />
            <Fig value={duration(g(st, 'Exploration', 'Time_Played'))} label="Time played" />
          </div>
        </Panel>
      </div>
      <Panel className="mt" title="Where you've been" aside={<span className="dim sm">{visits.length} systems in these journals · seen from above, coreward up</span>}>
        <TravelMap s={s} />
        <p className="cap">Dot size shows visits; the orange line is your last {Math.min(s.recentJumps.length, 25)} jumps. Most visited: {visits.slice(0, 3).map(([n, v]) => `${n} (${v[3]})`).join(', ')}.</p>
      </Panel>
    </>
  )
}

function TravelMap({ s }: { s: CommanderState }) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const sys = Object.entries(s.systems)
  const { w: W, h: H } = size
  let content = null
  if (sys.length && W > 0 && H > 0) {
    const xs = [...sys.map(([, v]) => v[0]), 0]
    const zs = [...sys.map(([, v]) => v[2]), 0]
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs)
    const m = 40
    const sc = Math.min((W - 2 * m) / Math.max(x1 - x0, 1), (H - 2 * m) / Math.max(z1 - z0, 1))
    const ox = (W - (x1 - x0) * sc) / 2
    const oy = (H - (z1 - z0) * sc) / 2
    const X = (x: number) => ox + (x - x0) * sc
    const Y = (z: number) => oy + (z1 - z) * sc
    const route = s.recentJumps.slice(-25).map((n) => s.systems[n]).filter(Boolean)
    const curName = s.location.system
    const cur = curName ? s.systems[curName] : undefined
    const top = sys.reduce((a, b) => (b[1][3] > a[1][3] ? b : a))
    const showTop = top[0] !== curName
    const scaleLy = [10, 25, 50, 100, 250, 500, 1000].find((v) => v * sc > 60) ?? 1000
    content = (
      <svg width={W} height={H} role="img" aria-label={`Map of ${sys.length} visited systems`}>
        <g className="grid">{[0.25, 0.5, 0.75].map((f) => <g key={f}><line x1={0} x2={W} y1={H * f} y2={H * f} /><line y1={0} y2={H} x1={W * f} x2={W * f} /></g>)}</g>
        {sys.map(([n, v]) => (
          <circle key={n} cx={X(v[0])} cy={Y(v[2])} r={1.8 + Math.sqrt(v[3]) * 1.3} className={v[3] > 1 ? 'sysdot' : 'sysdot faint'}>
            <title>{`${n} · ${v[3]} visit${v[3] === 1 ? '' : 's'}`}</title>
          </circle>
        ))}
        <polyline className="trail" points={route.map((v) => `${X(v[0]).toFixed(1)},${Y(v[2]).toFixed(1)}`).join(' ')} />
        <circle cx={X(0)} cy={Y(0)} r={6} className="sol" />
        <text x={X(0) + 10} y={Y(0) + 5} className="lbl blue">Sol</text>
        {showTop ? (
          <g>
            <circle cx={X(top[1][0])} cy={Y(top[1][2])} r={8} className="ring" />
            <line x1={X(top[1][0]) - 7} y1={Y(top[1][2]) + 6} x2={X(top[1][0]) - 24} y2={Y(top[1][2]) + 24} className="lead" />
            <text x={X(top[1][0]) - 26} y={Y(top[1][2]) + 40} textAnchor="middle" className="lbl">{top[0]}</text>
          </g>
        ) : null}
        {cur ? (
          <g>
            <circle cx={X(cur[0])} cy={Y(cur[2])} r={5} className="you" />
            <line x1={X(cur[0]) + 5} y1={Y(cur[2]) - 5} x2={X(cur[0]) + 24} y2={Y(cur[2]) - 24} className="lead or" />
            <text x={X(cur[0]) + 26} y={Y(cur[2]) - 28} className="lbl or">You: {curName}</text>
          </g>
        ) : null}
        <line x1={14} x2={14 + scaleLy * sc} y1={H - 16} y2={H - 16} className="scale" />
        <text x={14} y={H - 24} className="lbl dim">{scaleLy} LY</text>
      </svg>
    )
  }
  return <div className="map" ref={box}>{content}</div>
}
