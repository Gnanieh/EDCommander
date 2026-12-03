import type { CommanderState, Vec3 } from '@shared/types'
import { shipName } from '@shared/names'
import { FLAG, FLAG2, has, modeLabel, SCOOPABLE, statusChips } from '@shared/status'
import { unbankedTotals } from '@shared/unbanked'
import { Bar, Empty, ExtLinks, Fig, Panel } from '../components/ui'
import { ago, clock, credits, num, pct } from '../format'

const dist = (a?: Vec3, b?: Vec3) => (a && b ? Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) : 0)

function PipRow({ label, v }: { label: string; v: number }) {
  return (
    <div className="piprow">
      <span>{label}</span>
      <div className="pipcells">
        {[0, 1, 2, 3].map((i) => <i key={i} className={v >= 2 * (i + 1) ? 'f' : v === 2 * i + 1 ? 'h' : ''} />)}
      </div>
    </div>
  )
}

export default function Hud({ s, now }: { s: CommanderState; now: number }) {
  const st = s.status
  const L = s.location
  const fresh = st && now - Date.parse(st.timestamp) < 6 * 3600_000 && st.flags !== 0
  const flags = fresh ? st!.flags : 0
  const flags2 = fresh ? st!.flags2 : 0
  const mode = fresh ? modeLabel(flags, flags2) : L.docked ? 'Docked' : s.gameRunning ? 'In flight' : 'Offline'
  const chips = fresh ? statusChips(flags, flags2, st!.legalState) : []
  const cur = s.currentShipId != null ? s.ships[String(s.currentShipId)] : undefined
  const onFoot = has(flags2, FLAG2.OnFoot)

  const fuelCap = cur?.fuelMain ?? 0
  const fuel = fresh ? st!.fuelMain : undefined
  const cargoCap = cur?.cargoCap ?? 0
  const cargo = fresh && st!.cargo != null ? st!.cargo : s.cargo.count
  const where = L.docked && L.station ? `Docked at ${L.station}` : L.body && L.body !== L.system ? `Near ${L.body}` : L.supercruise ? 'In supercruise' : L.system ? 'In normal space' : ''

  // Route distances: from current system to each hop in turn.
  let prev = L.starPos
  let total = 0
  const hops = s.navRoute.map((h) => {
    const d = dist(prev, h.starPos)
    total += d
    prev = h.starPos
    return { ...h, d }
  })

  const ss = s.session
  const facts: [string, string | undefined][] = [
    ['Allegiance', L.allegiance],
    ['Government', L.government],
    ['Economy', L.economy],
    ['Security', L.security],
    ['Population', L.population ? num(L.population) : undefined],
    ['Faction', L.faction],
    ['Power', L.controllingPower ? `${L.controllingPower}${L.powerplayState ? ` · ${L.powerplayState}` : ''}` : undefined]
  ]

  return (
    <div className="hud">
      <Panel className="loc" title={<span className="tag big">{mode}</span>} aside={<span className="dim sm">Updated {ago(st?.timestamp ?? s.lastEventAt, now)}</span>}>
        <h2 className="sys">{L.system ?? 'Unknown system'}</h2>
        <p className="where">{where}{st?.destination && fresh ? <> · Target: <b>{st.destination}</b></> : null}</p>
        <ExtLinks name={L.system} kind="system" />
        {chips.length ? <div className="chips">{chips.map((c) => <span key={c.label} className={`chip ${c.tone}`}>{c.label}</span>)}</div> : null}
        <dl className="ro facts">
          {facts.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      </Panel>

      <Panel className="shipp" title={cur ? <a href={`#ship-${cur.id}`}>{cur.name || shipName(cur.type)}</a> : 'Ship'} aside={cur?.ident ? <span className="tag">{cur.ident}</span> : null}>
        {onFoot ? (
          <div className="gauges">
            <Gauge label="Oxygen" value={(st?.oxygen ?? 0) * 100} text={`${Math.round((st?.oxygen ?? 0) * 100)}%`} tone="blue" />
            <Gauge label="Health" value={(st?.health ?? 0) * 100} text={`${Math.round((st?.health ?? 0) * 100)}%`} tone="green" />
            {st?.temperature != null ? <p className="dim sm">Temperature {num(st.temperature)} K{st.gravity != null ? ` · Gravity ${st.gravity.toFixed(2)} g` : ''}</p> : null}
          </div>
        ) : (
          <div className="gauges">
            <Gauge label="Fuel" value={fuel != null ? pct(fuel, fuelCap) : 0} text={fuel != null ? `${fuel.toFixed(1)} / ${fuelCap} t` : `${fuelCap} t tank`} tone={has(flags, FLAG.LowFuel) ? 'red' : 'orange'} />
            {fresh && st!.fuelReservoir != null && cur?.fuelReserve ? (
              <Gauge label="Reservoir" value={pct(st!.fuelReservoir, cur.fuelReserve)} text={`${st!.fuelReservoir.toFixed(2)} t`} tone="orange" />
            ) : null}
            <Gauge label="Cargo" value={pct(cargo, cargoCap)} text={`${num(cargo)} / ${cargoCap} t`} tone="blue" />
          </div>
        )}
        {fresh && st!.pips ? (
          <div className="pipsbox">
            <PipRow label="SYS" v={st!.pips[0]} />
            <PipRow label="ENG" v={st!.pips[1]} />
            <PipRow label="WEP" v={st!.pips[2]} />
          </div>
        ) : null}
        <dl className="ro">
          <div><dt>Legal state</dt><dd>{fresh && st!.legalState ? st!.legalState.replace(/([a-z])([A-Z])/g, '$1 $2') : '–'}</dd></div>
          <div><dt>Max jump</dt><dd>{cur?.maxJump ? `${cur.maxJump.toFixed(2)} LY` : '–'}</dd></div>
          <div><dt>Rebuy</dt><dd>{credits(cur?.rebuy)}</dd></div>
          {fresh && st!.fireGroup != null ? <div><dt>Fire group</dt><dd>{String.fromCharCode(65 + st!.fireGroup)}</dd></div> : null}
        </dl>
      </Panel>

      <Panel className="route" title="Plotted route" aside={hops.length ? <span className="dim sm">{hops.length} jumps · {total.toFixed(1)} LY</span> : null}>
        {hops.length ? (
          <ol className="hops">
            {hops.map((h, i) => (
              <li key={h.system + i}>
                <span className="n">{i + 1}</span>
                <span className="sysn">{h.system}</span>
                <span className={`star ${SCOOPABLE.has(h.starClass?.[0]) ? 'scoop' : ''}`} title={SCOOPABLE.has(h.starClass?.[0]) ? 'Scoopable' : 'Not scoopable'}>{h.starClass}</span>
                <span className="d">{h.d.toFixed(1)} LY</span>
              </li>
            ))}
          </ol>
        ) : (
          <Empty>No route plotted. Plot one in the galaxy map and it shows here, with scoopable stars marked.</Empty>
        )}
      </Panel>

      <Panel className="sess" title="This session" aside={<span className="dim sm">{ss.start ? `Since ${clock(ss.start)}, ${ago(ss.start, now)}` : ''}</span>}>
        <div className="tiles">
          <Fig value={num(ss.jumps)} label="Jumps" />
          <Fig value={`${num(ss.distance, 1)} LY`} label="Distance" />
          {([
            [ss.bounties, 'Bounties earned'],
            [ss.bonds, 'Combat bonds'],
            [ss.missionRewards, `${ss.missions} mission${ss.missions === 1 ? '' : 's'}`],
            [ss.exploration, 'Exploration sold'],
            [ss.trade, 'Trade profit']
          ] as [number, string][]).filter(([v]) => v !== 0).map(([v, l]) => <Fig key={l} value={credits(v)} label={l} />)}
          {ss.materials ? <Fig value={num(ss.materials)} label="Materials picked up" /> : null}
          {s.powerplay && ss.merits ? <Fig value={num(ss.merits)} label="Merits" /> : null}
        </div>
      </Panel>

      <UnbankedPanel s={s} rebuy={cur?.rebuy} />

      <Panel className="feed" title="Event log" aside={<span className="dim sm">Newest first</span>}>
        {s.feed.length ? (
          <ul className="feedl">
            {s.feed.slice(0, 40).map((f, i) => (
              <li key={f.t + i} className={f.kind}>
                <time dateTime={f.t}>{clock(f.t)}</time>
                <span>{f.text}</span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>Nothing yet. Events appear here as you play.</Empty>
        )}
      </Panel>
    </div>
  )
}

function Gauge({ label, value, text, tone }: { label: string; value: number; text: string; tone: 'blue' | 'orange' | 'red' | 'green' }) {
  return (
    <div className="gauge">
      <div className="gl"><span>{label}</span><b>{text}</b></div>
      <Bar value={value} tone={tone} label={label} />
    </div>
  )
}

const plural = (n: number, w: string, many = `${w}s`) => `${num(n)} ${n === 1 ? w : many}`

function UnbankedPanel({ s, rebuy }: { s: CommanderState; rebuy?: number }) {
  const t = unbankedTotals(s.unbanked)
  const factions = (r: Record<string, number>) => Object.keys(r).length
  const rows: [string, string, string?][] = []
  if (t.bounties) rows.push(['Bounty vouchers', credits(t.bounties), plural(factions(s.unbanked.bounties), 'faction')])
  if (t.bonds) rows.push(['Combat bonds', credits(t.bonds), plural(factions(s.unbanked.bonds), 'faction')])
  if (t.systems) {
    const what = `${plural(t.systems, 'system')}, ${plural(t.bodies, 'body', 'bodies')}${t.firstDiscoveries ? `, ${num(t.firstDiscoveries)} first discovered` : ''}`
    rows.push(['Exploration data', t.exploration != null ? `≈ ${credits(t.exploration)}` : 'Value unknown', what])
  }
  if (t.samples) {
    const known = t.samples - t.organicUnpriced
    const value = known ? credits(t.organic) + (t.organicUnpriced ? ' +' : '') : 'Value unknown'
    rows.push(['Organic samples', value, `${plural(t.samples, 'sample')}${t.organicUnpriced ? `, ${num(t.organicUnpriced)} never sold before` : ''}`])
  }
  const over = rebuy != null && rebuy > 0 && t.total > rebuy
  const heading = !t.total
    ? rows.length ? 'Unsold data, value not known yet' : 'Nothing unbanked'
    : rebuy
      ? `You're carrying ${credits(t.total)} unbanked, ${over ? 'more than' : `${Math.round((t.total / rebuy) * 100)}% of`} your ${credits(rebuy)} rebuy`
      : `You're carrying ${credits(t.total)} unbanked`
  return (
    <Panel className="unb" title="Unbanked" aside={t.total ? <span className={`tag${over ? ' warn' : ''}`}>{credits(t.total)}</span> : null}>
      <p className={`unb-h${over ? ' warn' : ''}`}>{heading}</p>
      {rows.length ? (
        <dl className="ro">
          {rows.map(([k, v, sub]) => <div key={k}><dt>{k}</dt><dd>{v}{sub ? <span className="dim sm"> · {sub}</span> : null}</dd></div>)}
        </dl>
      ) : (
        <Empty>Bounty vouchers, combat bonds, unsold exploration data and organic samples show here until you cash them in. All of it is lost if your ship is destroyed.</Empty>
      )}
      {t.systems ? (
        <p className="dim sm unb-note">
          {t.perSystem != null
            ? `Exploration is estimated at your average of ${credits(Math.round(t.perSystem))} per system over ${plural(s.unbanked.explorationSold.systems, 'system')} sold. The journal doesn't give a value per body.`
            : "Exploration value shows once you've sold some data: it's estimated from your own payouts."}
        </p>
      ) : null}
    </Panel>
  )
}
