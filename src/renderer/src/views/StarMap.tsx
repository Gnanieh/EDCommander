import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import type { Body, CommanderState } from '@shared/types'
import { Empty, ExtLinks, Panel } from '../components/ui'
import { num } from '../format'

type Filter = 'all' | 'scanned' | 'mapped' | 'landed'
const FILTERS: [Filter, string][] = [['all', 'All visited'], ['scanned', 'Scanned'], ['mapped', 'Mapped'], ['landed', 'Landed']]
const matches = (f: Filter, list: Body[] | undefined): boolean =>
  f === 'all' || !!list?.some((b) => (f === 'scanned' ? b.kind != null : f === 'mapped' ? b.mapped : b.landed))

/** Map centre in galactic X/Z (LY) and zoom in pixels per LY. */
type View = { cx: number; cz: number; k: number }
type Sys = [string, [number, number, number, number]]
const STEPS = [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000]
const plural = (n: number, w: string) => `${num(n)} ${w}${n === 1 ? '' : 's'}`

function useSize(ref: RefObject<HTMLDivElement | null>) {
  const [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return size
}

function fitView(sys: Sys[], W: number, H: number): View {
  const xs = sys.map(([, v]) => v[0]), zs = sys.map(([, v]) => v[2])
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs)
  const m = 50
  const k = Math.min((W - 2 * m) / Math.max(x1 - x0, 1), (H - 2 * m) / Math.max(z1 - z0, 1), 40)
  return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, k }
}

/** Zoom by f, keeping the point dx/dy pixels from the centre where it is. */
function zoom(v: View, f: number, dx = 0, dy = 0): View {
  const k = Math.min(Math.max(v.k * f, 0.005), 400)
  return { k, cx: v.cx + dx / v.k - dx / k, cz: v.cz - dy / v.k + dy / k }
}

export default function StarMap({ s }: { s: CommanderState }) {
  const [filter, setFilter] = useState<Filter>('all')
  const [sel, setSel] = useState(s.location.system)
  const [q, setQ] = useState('')
  const [view, setView] = useState<View>()
  const box = useRef<HTMLDivElement>(null)
  const { w: W, h: H } = useSize(box)
  const drag = useRef<{ x: number; y: number; v: View; sys?: string; moved: boolean }>(undefined)

  const systems = Object.entries(s.systems)
  const hits = systems.filter(([n]) => matches(filter, s.bodies[n]))
  const fit = () => setView(fitView(hits.length ? hits : systems, W, H))

  // Fit when the map first gets a size and on each filter change, not on every resize or update.
  const ready = W > 0 && H > 0 && systems.length > 0
  useEffect(() => {
    if (ready) fit()
  }, [filter, ready]) // eslint-disable-line react-hooks/exhaustive-deps

  // React's wheel listener is passive, so it can't stop the page scrolling.
  useEffect(() => {
    const el = box.current
    if (!el) return
    const on = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      setView((v) => v && zoom(v, Math.exp(-e.deltaY * 0.0015), e.clientX - r.left - W / 2, e.clientY - r.top - H / 2))
    }
    el.addEventListener('wheel', on, { passive: false })
    return () => el.removeEventListener('wheel', on)
  }, [W, H])

  if (!systems.length) return <Empty>No systems yet. Each jump is added to the map.</Empty>

  const down = (e: PointerEvent<SVGSVGElement>) => {
    if (!view || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, v: view, sys: (e.target as Element).getAttribute('data-sys') ?? undefined, moved: false }
  }
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x, dy = e.clientY - d.y
    if (!d.moved && Math.hypot(dx, dy) < 4) return
    d.moved = true
    setView({ k: d.v.k, cx: d.v.cx - dx / d.v.k, cz: d.v.cz + dy / d.v.k })
  }
  const up = () => {
    const d = drag.current
    drag.current = undefined
    if (d && !d.moved && d.sys) setSel(d.sys)
  }
  const find = (text: string) => {
    setQ(text)
    const hit = systems.find(([n]) => n.toLowerCase() === text.trim().toLowerCase())
    if (!hit) return
    setSel(hit[0])
    setView((v) => v && { ...v, cx: hit[1][0], cz: hit[1][2] })
  }

  const all = Object.values(s.bodies).flat()
  const planets = all.filter((b) => b.kind && !b.star).length
  const scannedIn = systems.filter(([n]) => matches('scanned', s.bodies[n])).length
  const title = scannedIn ? `You've scanned bodies in ${num(scannedIn)} of the ${num(systems.length)} systems you visited` : `You've visited ${plural(systems.length, 'system')}`
  const count = (f: Filter) => (f === 'all' ? systems.length : systems.filter(([n]) => matches(f, s.bodies[n])).length)

  let content = null
  if (view && W > 0 && H > 0) {
    const X = (x: number) => W / 2 + (x - view.cx) * view.k
    const Y = (z: number) => H / 2 - (z - view.cz) * view.k
    const step = STEPS.find((v) => v * view.k >= 80) ?? 25000
    const gx: number[] = [], gz: number[] = []
    for (let x = Math.ceil((view.cx - W / 2 / view.k) / step) * step; X(x) <= W; x += step) gx.push(x)
    for (let z = Math.ceil((view.cz - H / 2 / view.k) / step) * step; Y(z) >= 0; z += step) gz.push(z)
    const hitSet = new Set(hits.map(([n]) => n))
    // Draw matching systems last, so they sit on top.
    const order = filter === 'all' ? systems : [...systems.filter(([n]) => !hitSet.has(n)), ...hits]
    const labelled = filter !== 'all' && hits.length <= 25 ? hits : []
    const route = s.recentJumps.slice(-25).map((n) => s.systems[n]).filter(Boolean)
    const curName = s.location.system
    const cur = curName ? s.systems[curName] : undefined
    const selV = sel ? s.systems[sel] : undefined
    content = (
      <svg width={W} height={H} role="img" aria-label={`Map of ${systems.length} visited systems`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => (drag.current = undefined)}>
        <g className="grid">
          {gx.map((x) => <line key={`x${x}`} x1={X(x)} x2={X(x)} y1={0} y2={H} />)}
          {gz.map((z) => <line key={`z${z}`} x1={0} x2={W} y1={Y(z)} y2={Y(z)} />)}
        </g>
        <polyline className="trail" points={route.map((v) => `${X(v[0]).toFixed(1)},${Y(v[2]).toFixed(1)}`).join(' ')} />
        {order.map(([n, v]) => {
          const cls = filter === 'all' ? (v[3] > 1 ? 'sysdot' : 'sysdot faint') : hitSet.has(n) ? 'sysdot hit' : 'sysdot off'
          return (
            <circle key={n} data-sys={n} cx={X(v[0])} cy={Y(v[2])} r={1.8 + Math.sqrt(v[3]) * 1.3} className={cls}>
              <title>{`${n} · ${plural(v[3], 'visit')}`}</title>
            </circle>
          )
        })}
        <circle cx={X(0)} cy={Y(0)} r={6} className="sol" />
        <text x={X(0) + 10} y={Y(0) + 5} className="lbl blue">Sol</text>
        {labelled.filter(([n]) => n !== sel && n !== curName).map(([n, v]) => (
          <text key={n} x={X(v[0]) + 8} y={Y(v[2]) + 4} className="lbl sm">{n}</text>
        ))}
        {cur ? (
          <g>
            <circle cx={X(cur[0])} cy={Y(cur[2])} r={5} className="you" />
            <text x={X(cur[0]) + 10} y={Y(cur[2]) - 10} className="lbl or">You: {curName}</text>
          </g>
        ) : null}
        {selV && sel !== curName ? (
          <g>
            <circle cx={X(selV[0])} cy={Y(selV[2])} r={9} className="ring" />
            <text x={X(selV[0]) + 13} y={Y(selV[2]) + 5} className="lbl">{sel}</text>
          </g>
        ) : selV ? <circle cx={X(selV[0])} cy={Y(selV[2])} r={9} className="ring or" /> : null}
        <line x1={14} x2={14 + step * view.k} y1={H - 16} y2={H - 16} className="scale" />
        <text x={14} y={H - 24} className="lbl dim">{num(step)} LY</text>
      </svg>
    )
  }

  return (
    <>
      <h2 className="title">{title}</h2>
      <div className="maptools">
        <div className="filters" role="group" aria-label="Show systems">
          {FILTERS.map(([id, label]) => (
            <button key={id} className="btn sm" aria-pressed={filter === id} onClick={() => setFilter(id)} title={plural(count(id), 'system')}>
              {label} <span className="cnt">{num(count(id))}</span>
            </button>
          ))}
        </div>
        <input type="search" list="map-systems" value={q} onChange={(e) => find(e.target.value)} placeholder="Find a system" aria-label="Find a visited system" autoComplete="off" />
        <datalist id="map-systems">{systems.map(([n]) => <option key={n} value={n} />)}</datalist>
      </div>
      <div className="mapgrid">
        <div>
          <div className="map" ref={box}>
            {content}
            <div className="mapctl">
              <button className="btn sm" aria-label="Zoom in" onClick={() => setView((v) => v && zoom(v, 1.6))}>+</button>
              <button className="btn sm" aria-label="Zoom out" onClick={() => setView((v) => v && zoom(v, 1 / 1.6))}>−</button>
              <button className="btn sm" onClick={fit} title="Fit the systems shown">Fit</button>
            </div>
          </div>
          <p className="cap">
            Drag to pan, scroll to zoom, click a system to see its bodies. Seen from above, coreward up. The orange line is your last {Math.min(s.recentJumps.length, 25)} jumps.
            {' '}{plural(planets, 'planet')} scanned, {num(all.filter((b) => b.mapped).length)} mapped, {num(all.filter((b) => b.landed).length)} landed on, {num(all.filter((b) => b.firstDiscovered).length)} first discovered.
          </p>
        </div>
        {sel && s.systems[sel] ? <SystemInfo s={s} name={sel} /> : <Panel><p className="cap">Click a system to see its bodies.</p></Panel>}
      </div>
    </>
  )
}

const ly = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

function kindLabel(b: Body): string {
  if (!b.kind) return 'Type not scanned'
  if (!b.star) return b.kind
  if (b.kind === 'N') return 'Neutron star'
  if (b.kind === 'H' || b.kind === 'SupermassiveBlackHole') return 'Black hole'
  if (b.kind.startsWith('D')) return `White dwarf (${b.kind})`
  return `Class ${b.kind} star`
}

function SystemInfo({ s, name }: { s: CommanderState; name: string }) {
  const v = s.systems[name]
  const here = name === s.location.system
  const cur = s.location.system ? s.systems[s.location.system] : undefined
  const bodies = [...(s.bodies[name] ?? [])].sort((a, b) => (a.distanceLs ?? Infinity) - (b.distanceLs ?? Infinity))
  return (
    <Panel className="sysinfo" title={name} aside={<ExtLinks name={name} kind="system" className="sm" />}>
      <p className="dim sm">
        {plural(v[3], 'visit')} · {num(ly(v, [0, 0, 0]), 1)} LY from Sol
        {here ? ' · you are here' : cur ? ` · ${num(ly(v, cur), 1)} LY from you` : ''}
      </p>
      {bodies.length ? (
        <ul className="bodies">
          {bodies.map((b) => (
            <li key={b.id}>
              <b title={b.name}>{b.name.startsWith(name + ' ') ? b.name.slice(name.length + 1) : b.name}</b>
              <span className="dim">{kindLabel(b)}{b.distanceLs ? ` · ${num(b.distanceLs)} ls` : ''}</span>
              <span className="tags">
                {b.mapped ? <span className="chip warn tiny nom">Mapped</span> : null}
                {b.landed ? <span className="chip warn tiny nom">Landed</span> : null}
                {b.firstDiscovered ? <span className="chip ok tiny nom">First discovered</span> : null}
                {b.terraformable ? <span className="chip ok tiny nom">Terraformable</span> : null}
                {b.landable && !b.landed ? <span className="chip info tiny nom">Landable</span> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="cap">You haven't scanned a body here.</p>
      )}
    </Panel>
  )
}
