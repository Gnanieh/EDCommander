import { Fragment, useEffect, useRef, type PointerEvent as RPointerEvent, type ReactNode } from 'react'
import type { CommanderState, OverlayState } from '@shared/types'
import { BLOCK_IDS, type BlockId } from '@shared/overlay'
import { FLAG, has, isScoopable, modeLabel, statusChips } from '@shared/status'
import { unbankedTotals } from '@shared/unbanked'
import { miningTotals } from '@shared/mining'
import { nextRow, type Route } from '@shared/route'
import { guide, sameBody, type Waypoint } from '@shared/waypoints'
import { generaLeft, spacing, spacingVerdict, speciesLeft } from '@shared/exobio'
import { Bar } from '../components/ui'
import { CompassArrow, guidanceText } from '../components/Compass'
import { credits, num, pct, timeLeft } from '../format'
import { keyLabel, useNow, useOverlayState, useRoute, useSnapshot, useWaypoints } from '../hooks'

/** Root of the `#overlay` window: no header or nav, transparent page. */
export default function OverlayRoot() {
  const snap = useSnapshot()
  const ov = useOverlayState()
  const now = useNow(5_000)
  const route = useRoute()
  const waypoints = useWaypoints()
  const wp = waypoints.list.find((w) => w.id === waypoints.active)

  useEffect(() => {
    document.documentElement.classList.add('ov')
  }, [])

  const editing = !!ov?.editing
  let body
  if (!snap) body = <p className="ov-min">Starting…</p>
  else if (snap.meta.error) body = <p className="ov-min">Journal folder not found</p>
  else if (snap.meta.loading && !snap.state.commander.name) body = <p className="ov-min">Reading journals…</p>
  else body = <OverlayHud s={snap.state} now={now} route={route} wp={wp} blocks={ov?.blocks ?? BLOCK_IDS} />

  return (
    <div className={`ov-root${editing ? ' editing' : ''}`}>
      {body}
      {editing && ov ? <EditBar ov={ov} /> : null}
    </div>
  )
}

/** Blocks that are one line in the `<dl>`; the others (chips, compass, gauges) stand alone. */
const ROWS = new Set<BlockId>(['mining', 'legal', 'jump', 'route', 'mission', 'sample', 'bio', 'unbanked'])

function OverlayHud({ s, now, route, wp, blocks }: { s: CommanderState; now: number; route?: Route; wp?: Waypoint; blocks: readonly BlockId[] }) {
  const st = s.status
  const fresh = !!st && now - Date.parse(st.timestamp) < 6 * 3600_000 && st.flags !== 0
  if (!fresh) {
    return (
      <p className="ov-min" role="status">
        <i className="dot" /> Game closed
      </p>
    )
  }
  const L = s.location
  const flags = st.flags
  // Legal state has its own row, so leave it out of the chips.
  const chips = statusChips(flags, st.flags2).filter((c) => c.tone === 'bad' || c.tone === 'warn').slice(0, 3)
  const cur = s.currentShipId != null ? s.ships[String(s.currentShipId)] : undefined
  const fuelCap = cur?.fuelMain ?? 0
  const cargoCap = cur?.cargoCap ?? 0
  const cargo = st.cargo ?? s.cargo.count
  const legal = st.legalState ? st.legalState.replace(/([a-z])([A-Z])/g, '$1 $2') : undefined

  const unb = unbankedTotals(s.unbanked)
  const mining = s.session.mining
  const mined = mining ? miningTotals(mining, s.sellPrices) : undefined
  const sp = spacing(s.bioScan, st)
  const sampling = s.bioScan && !s.bioScan.analysed ? s.bioScan : undefined
  const bio = !sampling && L.system && st.bodyName ? s.bodies[L.system]?.find((b) => sameBody(b.name, st.bodyName))?.bio : undefined
  const bioLeft = bio ? speciesLeft(bio) : undefined
  const atRisk = !!cur?.rebuy && unb.total > cur.rebuy
  const next = s.navRoute[0]
  const scoop = next ? isScoopable(next.starClass) : false
  const ri = route ? nextRow(route) : -1
  const target = route && ri >= 0 ? route.rows[ri] : undefined
  const targetsLeft = route ? route.rows.filter((r) => !r.done).length : 0

  let mission: { name: string; left: number; dest?: string } | undefined
  for (const m of Object.values(s.missions)) {
    if (m.state === 'failed' || !m.expiry) continue
    const left = Date.parse(m.expiry) - now
    if (!(left > 0)) continue
    if (!mission || left < mission.left) mission = { name: m.name, left, dest: [m.system, m.station].filter(Boolean).join(' · ') || undefined }
  }

  // null: the block has nothing to show right now.
  const parts: Record<BlockId, ReactNode> = {
    warnings: chips.length ? <div className="ov-chips">{chips.map((c) => <span key={c.label} className={`chip ${c.tone}`}>{c.label}</span>)}</div> : null,
    compass: wp ? <OverlayCompass s={s} wp={wp} /> : null,
    fuel: fuelCap > 0 || st.fuelMain != null ? (
      <div className="ov-g">
        <div className="ov-gl"><span>Fuel</span><b>{st.fuelMain != null ? `${st.fuelMain.toFixed(1)} / ${fuelCap} t` : '–'}</b></div>
        <Bar value={st.fuelMain != null ? pct(st.fuelMain, fuelCap) : 0} tone={has(flags, FLAG.LowFuel) ? 'red' : 'orange'} label="Fuel" />
      </div>
    ) : null,
    cargo: cargoCap > 0 ? (
      <div className="ov-g">
        <div className="ov-gl"><span>Cargo</span><b>{num(cargo)} / {cargoCap} t</b></div>
        <Bar value={pct(cargo, cargoCap)} tone="blue" label="Cargo" />
      </div>
    ) : null,
    mining: mining && mined ? (
      <div>
        <dt>Mining</dt>
        <dd>{num(mined.tonnes)} t{mined.rate != null ? ` · ${num(mined.rate, 1)} t/h` : ''} · {num(mining.limpets)} limpet{mining.limpets === 1 ? '' : 's'}</dd>
      </div>
    ) : null,
    legal: <div><dt>Legal</dt><dd className={legal && legal !== 'Clean' ? 'warn' : ''}>{legal ?? '–'}</dd></div>,
    jump: (
      <div>
        <dt>Next jump</dt>
        <dd>
          {next ? (
            <>
              {next.system}
              <span className={`star ${scoop ? 'scoop' : ''}`} title={scoop ? 'Scoopable' : 'Not scoopable'}>{next.starClass}</span>
              {scoop ? <span className="ov-scoop">scoop</span> : null}
              {s.navRoute.length > 1 ? <span className="dim"> · {s.navRoute.length} left</span> : null}
            </>
          ) : <span className="dim">No route</span>}
        </dd>
      </div>
    ),
    route: target ? (
      <div>
        <dt>Route</dt>
        <dd title={[target.system, target.body, target.species].filter(Boolean).join(' · ')}>
          {target.body ?? target.system}
          {/* The row is one line wide: the species matters more than the count. */}
          <span className="dim"> · {target.species ?? `${num(targetsLeft)} left`}</span>
        </dd>
      </div>
    ) : null,
    mission: (
      <div>
        <dt>Mission</dt>
        <dd>
          {mission ? (
            <>
              <span className={mission.left < 2 * 3600_000 ? 'soon' : ''}>{timeLeft(mission.left)}</span> · {mission.name}
              {mission.dest ? <span className="dim"> → {mission.dest}</span> : null}
            </>
          ) : <span className="dim">None active</span>}
        </dd>
      </div>
    ),
    sample: sampling ? (
      <div>
        <dt>Sample</dt>
        <dd title={sampling.body}>
          <b>{sampling.samples} of 3</b>
          {sampling.samples >= 3 ? <span className="dim"> · analysing</span> : null}
          {sp ? <span className={sp.clear ? 'ov-go' : 'soon'}> · {spacingVerdict(sp, sampling)}</span> : null}
          <span className="dim"> · {sampling.name}</span>
        </dd>
      </div>
    ) : null,
    bio: bio && bioLeft ? (
      <div>
        <dt>Bio</dt>
        <dd>
          <b>{bioLeft} of {bio.signals} left</b>
          {generaLeft(bio).length ? <span className="dim"> · {generaLeft(bio).map((g) => g.name).join(', ')}</span> : null}
        </dd>
      </div>
    ) : null,
    unbanked: unb.total ? (
      <div>
        <dt>Unbanked</dt>
        <dd>
          <span className={atRisk ? 'warn' : ''}>{credits(unb.total)}</span>
          {cur?.rebuy ? <span className="dim"> · rebuy {credits(cur.rebuy)}</span> : null}
        </dd>
      </div>
    ) : null
  }

  // Rows next to each other share one list, so they look as they did before layouts.
  const out: ReactNode[] = []
  let rows: BlockId[] = []
  const endRows = () => {
    // Keyed by its first row, so a block coming and going above it doesn't remount the list.
    if (rows.length) out.push(<dl key={`rows-${rows[0]}`} className="ov-rows">{rows.map((id) => <Fragment key={id}>{parts[id]}</Fragment>)}</dl>)
    rows = []
  }
  for (const id of blocks) {
    if (!parts[id]) continue
    if (ROWS.has(id)) rows.push(id)
    else {
      endRows()
      out.push(<Fragment key={id}>{parts[id]}</Fragment>)
    }
  }
  endRows()

  return (
    <section className="ov-hud" aria-label="HUD overlay">
      <div className="ov-head">
        <h1 className="ov-sys">{L.system ?? 'Unknown system'}</h1>
        <span className="ov-mode">{modeLabel(flags, st.flags2)}</span>
      </div>
      {out}
    </section>
  )
}

/** The followed waypoint: arrow, distance and bearing. */
function OverlayCompass({ s, wp }: { s: CommanderState; wp: Waypoint }) {
  const g = guide(s.status, wp)
  return (
    <div className="ov-wp">
      <CompassArrow g={g} size={56} />
      <div>
        <b>{wp.name}</b>
        <span className={g.kind === 'ok' ? '' : 'dim'}>{guidanceText(g, wp)}</span>
      </div>
    </div>
  )
}

function EditBar({ ov }: { ov: OverlayState }) {
  const drag = useRef<{ x: number; y: number; w: number; h: number } | null>(null)
  const down = (e: RPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.screenX, y: e.screenY, w: window.outerWidth, h: window.outerHeight }
  }
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (d) void window.ed.overlay.size(d.w + e.screenX - d.x, d.h + e.screenY - d.y)
  }
  const up = () => {
    drag.current = null
  }
  return (
    <>
      <div className="ov-edit">
        <p>Drag to move. Works over borderless or windowed mode, not exclusive fullscreen.</p>
        <label className="ov-op">
          Opacity
          <input type="range" min={30} max={100} step={5} value={Math.round(ov.opacity * 100)} onChange={(e) => void window.ed.overlay.opacity(Number(e.target.value) / 100)} />
        </label>
        <button className="btn sm primary" onClick={() => void window.ed.overlay.edit(false)}>Done</button>
        <span className="dim">{keyLabel(ov.keys.edit)}</span>
      </div>
      <div className="ov-grip" title="Drag to resize" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
    </>
  )
}
