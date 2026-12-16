import { Fragment, useEffect, useMemo, useState } from 'react'
import type { CommanderState, MaterialType, Ship } from '@shared/types'
import { MATERIALS, MATERIAL_CAP, blueprintName, moduleName, shipName } from '@shared/names'
import { BLUEPRINTS, EXPERIMENTALS, gradesOf, heldOf, pinCoins, pinNeeds, pinPlan, tradeOptions, type Cost, type MaterialNeed, type Pin } from '@shared/engineering'
import { Empty, Panel, Pips } from '../components/ui'
import { num, pct } from '../format'

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
const matName = (sym: string) => MATERIALS[sym]?.name ?? sym
const bpName = (bp: string) => BLUEPRINTS[bp]?.name ?? blueprintName(bp)
const shipLabel = (sh: Ship) => (sh.name ? `${sh.name} (${shipName(sh.type)})` : shipName(sh.type))
const catLabel = (type: MaterialType, cat: string) => (type === 'Raw' ? `Category ${cat}` : cat)

// The in-game trader grid: one panel per type, a row per category, a column per grade.
const TYPES: MaterialType[] = ['Raw', 'Manufactured', 'Encoded']
const GRID = TYPES.map((type) => {
  const rows = new Map<string, string[]>()
  for (const [sym, m] of Object.entries(MATERIALS)) {
    if (m.type !== type || !m.category) continue
    const row = rows.get(m.category) ?? []
    row[m.grade - 1] = sym
    rows.set(m.category, row)
  }
  const cats = [...rows.keys()].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  return { type, rows: cats.map((cat) => ({ cat, cells: rows.get(cat)! })) }
})

// Blueprint select options, grouped by module.
const BP_GROUPS = (() => {
  const groups = new Map<string, string[]>()
  for (const [k, b] of Object.entries(BLUEPRINTS)) groups.set(b.module, [...(groups.get(b.module) ?? []), k])
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([module, keys]) => ({ module, keys: keys.sort((a, b) => bpName(a).localeCompare(bpName(b))) }))
})()

export default function Trader({ s }: { s: CommanderState }) {
  const [pins, setPins] = useState<Pin[]>()
  const [pick, setPick] = useState<string>()

  useEffect(() => {
    let alive = true
    void window.ed.pins.get().then((p) => alive && setPins(p))
    return () => {
      alive = false
    }
  }, [])

  const needs = useMemo(() => pinNeeds(pins ?? [], s), [pins, s])
  const coins = useMemo(() => pinCoins(pins ?? [], s), [pins, s])

  if (!pins) return <p className="dim">Loading pins…</p>

  const save = (next: Pin[]) => {
    setPins(next)
    void window.ed.pins.save(next)
  }
  const bySym = Object.fromEntries(needs.map((n) => [n.sym, n]))
  // Materials the pins use aren't offered as trade sources.
  const keep: Cost = Object.fromEntries(needs.map((n) => [n.sym, n.target]))
  const short = needs.reduce((a, n) => a + n.missing, 0)
  const heading = !pins.length
    ? 'Pin a blueprint to see what to gather and what to trade for'
    : short
      ? `${plural(pins.length, 'pinned blueprint')} ${pins.length === 1 ? 'is' : 'are'} short of ${plural(short, 'material')}`
      : `${plural(pins.length, 'pinned blueprint')} ${pins.length === 1 ? 'has' : 'have'} every material`

  return (
    <>
      <h2 className="title">{heading}</h2>
      <PinForm s={s} onPin={(p) => save([...pins, p])} />
      {pins.length ? <Pins s={s} pins={pins} onRemove={(id) => save(pins.filter((p) => p.id !== id))} /> : null}
      {needs.length ? <Needs s={s} needs={needs} keep={keep} coins={coins} /> : null}
      {GRID.map((g) => (
        <Panel key={g.type} className="mt" title={`${g.type} trader`}>
          <div className="scroll">
            <table className="tgrid">
              <thead>
                <tr>
                  <th scope="col">Category</th>
                  {g.rows[0].cells.map((_, i) => <th key={i} scope="col">G{i + 1} <span className="dim">· cap {MATERIAL_CAP[i + 1]}</span></th>)}
                </tr>
              </thead>
              <tbody>
                {g.rows.map((r) => (
                  <Fragment key={r.cat}>
                    <tr>
                      <th scope="row">{catLabel(g.type, r.cat)}</th>
                      {r.cells.map((sym) => <td key={sym}><Cell s={s} sym={sym} need={bySym[sym]} on={sym === pick} onPick={() => setPick(sym === pick ? undefined : sym)} /></td>)}
                    </tr>
                    {/* The picked material's trades open right under its row. */}
                    {pick && r.cells.includes(pick) ? (
                      <tr><td colSpan={r.cells.length + 1}><Detail s={s} sym={pick} need={bySym[pick]} keep={keep} onClose={() => setPick(undefined)} /></td></tr>
                    ) : null}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ))}
      <p className="cap">
        Trade rates used here: 6 to 1 for one grade up, 1 to 3 for one grade down, and 6 times the cost across categories of the same type. Check them at a trader before you rely on them.
      </p>
    </>
  )
}

function Cell({ s, sym, need, on, onPick }: { s: CommanderState; sym: string; need?: MaterialNeed; on: boolean; onPick: () => void }) {
  const held = heldOf(s, sym)
  const cap = MATERIAL_CAP[MATERIALS[sym].grade]
  const p = pct(held, cap)
  const cls = ['tcell', on ? 'on' : '', held ? '' : 'zero', need ? (need.missing ? 'short' : 'met') : ''].filter(Boolean).join(' ')
  return (
    <button className={cls} aria-pressed={on} onClick={onPick}>
      <span className="tn">{matName(sym)}</span>
      <span className="tf"><b>{held}</b>/{cap}</span>
      <span className={`bar ${p >= 90 ? 'orange' : 'blue'}`} aria-hidden="true"><i style={{ transform: `scaleX(${p / 100})` }} /></span>
      {need ? <span className="tneed">Pins {held}/{need.target}</span> : null}
    </button>
  )
}

function Detail({ s, sym, need, keep, onClose }: { s: CommanderState; sym: string; need?: MaterialNeed; keep: Cost; onClose: () => void }) {
  const m = MATERIALS[sym]
  const missing = need?.missing ?? 0
  const opts = tradeOptions(s, sym, Math.max(1, missing), keep)
  return (
    <div className="tdetail">
      <div className="ph">
        <h3>{m.name}</h3>
        <span className="dim sm">
          G{m.grade} {m.category ? catLabel(m.type, m.category) : m.type} · {heldOf(s, sym)}/{MATERIAL_CAP[m.grade]} held{need ? ` · pins need ${need.target}` : ''}
        </span>
      </div>
      {opts.length ? (
        <table className="tsrc">
          <thead>
            <tr><th>Trade from</th><th className="r">Spare</th><th className="r">Rate</th><th className="r">Can get</th>{missing ? <th className="r">For {missing}, give</th> : null}</tr>
          </thead>
          <tbody>
            {opts.map((o, i) => (
              <tr key={o.from}>
                <td>{matName(o.from)}{missing && i === 0 && o.can >= missing ? <span className="chip ok tiny">Best</span> : null}</td>
                <td className="r">{o.spare}</td>
                <td className="r nowrap">{o.give} : {o.get}</td>
                <td className="r">{o.can}</td>
                {missing ? <td className="r">{o.can >= missing ? o.cost : '–'}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      ) : <Empty>{m.category ? 'Nothing you hold trades into this.' : "This material can't be traded."}</Empty>}
      <div className="qfoot">
        <span className="dim sm">Spare is what you hold, less what your pins need.</span>
        <button className="btn sm" onClick={onClose}>Close</button>
      </div>
    </div>
  )
}

function PinForm({ s, onPin }: { s: CommanderState; onPin: (p: Pin) => void }) {
  const [bp, setBp] = useState('')
  const [grade, setGrade] = useState(0)
  const [fit, setFit] = useState('')
  const [x, setX] = useState('')

  // Engineered modules of the same kind in your fleet: one with this blueprint starts from its grade.
  const family = bp.split('_')[0].toLowerCase()
  const fits = bp
    ? Object.values(s.ships).flatMap((sh) => sh.modules
      .filter((m) => m.eng?.blueprint?.split('_')[0].toLowerCase() === family)
      .map((m) => ({ value: `${sh.id}|${m.slot}`, label: `${shipLabel(sh)} · ${moduleName(m.item)}: ${bpName(m.eng!.blueprint)} G${m.eng!.level}` })))
    : []

  const choose = (v: string) => {
    setBp(v)
    setGrade(Math.max(0, ...gradesOf(v)))
    setFit('')
    setX('')
  }
  const pin = () => {
    const [ship, slot] = fit.split('|')
    onPin({ id: `p-${Date.now().toString(36)}`, blueprint: bp, grade, ship: slot ? Number(ship) : undefined, slot: slot || undefined, experimental: x || undefined })
    choose('')
  }

  return (
    <Panel title="Pin a blueprint">
      <div className="qfields">
        <label className="qfield">
          <span className="dim sm">Blueprint</span>
          <select value={bp} onChange={(e) => choose(e.target.value)}>
            <option value="">Choose…</option>
            {BP_GROUPS.map((g) => (
              <optgroup key={g.module} label={g.module}>
                {g.keys.map((k) => <option key={k} value={k}>{bpName(k)}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        <label className="qfield">
          <span className="dim sm">Target grade</span>
          <select value={grade} onChange={(e) => setGrade(Number(e.target.value))} disabled={!bp}>
            {gradesOf(bp).map((g) => <option key={g} value={g}>Grade {g}</option>)}
          </select>
        </label>
        <label className="qfield">
          <span className="dim sm">Fitted module (optional)</span>
          <select value={fit} onChange={(e) => setFit(e.target.value)} disabled={!fits.length}>
            <option value="">{bp && !fits.length ? 'No engineered module of this kind' : 'None: start from scratch'}</option>
            {fits.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
        </label>
        <label className="qfield">
          <span className="dim sm">Experimental effect (optional)</span>
          <select value={x} onChange={(e) => setX(e.target.value)} disabled={!BLUEPRINTS[bp]?.x}>
            <option value="">None</option>
            {(BLUEPRINTS[bp]?.x ?? []).map((k) => <option key={k} value={k}>{EXPERIMENTALS[k].name}</option>)}
          </select>
        </label>
      </div>
      <div className="qfoot">
        <span className="dim sm">Rolls are an estimate: grade N takes N rolls at full engineer reputation.</span>
        <button className="btn primary" onClick={pin} disabled={!bp || !grade}>Pin blueprint</button>
      </div>
    </Panel>
  )
}

function Pins({ s, pins, onRemove }: { s: CommanderState; pins: Pin[]; onRemove: (id: string) => void }) {
  return (
    <Panel className="mt scroll" title="Pinned blueprints">
      <table className="tpins">
        <thead><tr><th>Blueprint</th><th>Module</th><th>Starts from</th><th className="r">Rolls left</th><th /></tr></thead>
        <tbody>
          {pins.map((p) => {
            const plan = pinPlan(p, s)
            const sh = p.ship != null ? s.ships[String(p.ship)] : undefined
            const rolls = plan?.steps.reduce((a, st) => a + st.rolls, 0) ?? 0
            return (
              <tr key={p.id}>
                <td>
                  <span className="eng"><Pips n={p.grade} />{bpName(p.blueprint)} G{p.grade}</span>
                  {p.experimental ? <span className="eng x"> + {EXPERIMENTALS[p.experimental]?.name}</span> : null}
                </td>
                <td>{plan?.module && sh ? `${shipLabel(sh)} · ${moduleName(plan.module.item)}` : BLUEPRINTS[p.blueprint]?.module}</td>
                <td className="nowrap">{plan?.level ? `G${plan.level} at ${Math.round(plan.quality * 100)}%` : 'From scratch'}</td>
                <td className="r">{rolls ? `about ${rolls}` : plan?.experimental ? 'Experimental only' : 'Done'}</td>
                <td className="r"><button className="btn sm" onClick={() => onRemove(p.id)} aria-label={`Remove ${bpName(p.blueprint)} G${p.grade}`}>Remove</button></td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </Panel>
  )
}

function Needs({ s, needs, keep, coins }: { s: CommanderState; needs: MaterialNeed[]; keep: Cost; coins: { next: number; target: number } }) {
  // The journal's Statistics event writes the balance at each login.
  const held = s.statistics?.Bank_Account?.MercCoins_Current
  return (
    <Panel className="mt scroll" title="Materials for your pins" aside={<span className="dim sm">Summed across all pins</span>}>
      <table className="tneeds">
        <thead>
          <tr><th>Material</th><th className="r">Next grade</th><th className="r">To target</th><th className="r">Held</th><th className="r">Missing</th><th>Trade for it</th></tr>
        </thead>
        <tbody>
          {needs.map((n) => (
            <tr key={n.sym} className={n.missing ? '' : 'muted'}>
              <td><Pips n={MATERIALS[n.sym]?.grade ?? 0} />{matName(n.sym)}</td>
              <td className="r">{n.next ? num(n.next) : '–'}</td>
              <td className="r">{num(n.target)}</td>
              <td className="r">{num(n.held)}</td>
              <td className={`r ${n.missing ? 'short' : ''}`}><b>{n.missing ? num(n.missing) : '–'}</b></td>
              <td className="sm">{n.missing ? tradeHint(s, n, keep) : <span className="dim">Covered</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {coins.target ? (
        <p className="sm">
          These pins also cost about {num(coins.target)} Merc Coins, {num(coins.next)} of them for the next grade
          {typeof held === 'number' ? <>. You had {num(held)} at your last login{held < coins.target ? <span className="warnt">, {num(coins.target - held)} short</span> : null}.</> : '.'}
        </p>
      ) : null}
    </Panel>
  )
}

function tradeHint(s: CommanderState, n: MaterialNeed, keep: Cost): string {
  if (!MATERIALS[n.sym]?.category) return "Can't be traded"
  const best = tradeOptions(s, n.sym, n.missing, keep)[0]
  if (!best) return 'No spare material trades into it'
  if (best.can < n.missing) return `Up to ${best.can} from ${matName(best.from)} (${best.give} : ${best.get})`
  return `Give ${best.cost} ${matName(best.from)} (${best.give} : ${best.get})`
}
