import { useEffect, useMemo, useRef, useState } from 'react'
import type { CommanderState } from '@shared/types'
import { MAX_BUILDS, type SavedBuild } from '@shared/builds'
import { blueprintName, shipName } from '@shared/names'
import { EXPERIMENTALS } from '@shared/engineering'
import {
  GROUPS, HULLS, edit, figures, fromSaved, fromShip, groupOf, moduleLabel, optionsFor, ownedModules, rankLock, slotChanges, slotLabel, stock,
  toSaved, toSpend, type Build, type Figures, type LoadoutSlot, type OutfittingModule
} from '@shared/shipbuild'
import { Bar, Empty, Fig, Panel } from '../components/ui'
import Schematic from '../components/Schematic'
import { credits, dateTime, num, pct } from '../format'

/** The build being edited: where it came from, and what to compare it with. */
interface Open {
  build: Build
  name: string
  /** The saved build it is, once saved. */
  id?: string
  /** The fleet ship it started from. */
  shipId?: number
  /** The build as it started, for the changes list. */
  base: Build
  /** When it was opened: a new one resets the editor, a save doesn't. */
  opened: number
}

const shipLabel = (s: CommanderState, id: number) => {
  const sh = s.ships[String(id)]
  return sh ? sh.name || shipName(sh.type) : `ship ${id}`
}

function delta(n: number, digits: number, unit = ''): string {
  const r = Number(n.toFixed(digits))
  if (r === 0) return ''
  return `${r > 0 ? '+' : '−'}${num(Math.abs(r), digits)}${unit}`
}

export default function Planner({ s, arg }: { s: CommanderState; arg?: string }) {
  const [builds, setBuilds] = useState<SavedBuild[]>()
  const [open, setOpen] = useState<Open>()
  useEffect(() => {
    let alive = true
    void window.ed.builds.get().then((b) => alive && setBuilds(b))
    return () => {
      alive = false
    }
  }, [])

  // "Plan a refit" on a ship page links here as #ships-planner-<ship id>.
  useEffect(() => {
    const sh = arg ? s.ships[arg] : undefined
    const b = sh ? fromShip(sh) : undefined
    if (sh && b) setOpen({ build: b, base: b, name: `${sh.name || shipName(sh.type)} refit`, shipId: sh.id, opened: Date.now() })
    // Only when the link changes, not on every journal update.
  }, [arg])

  const save = (list: SavedBuild[]) => {
    setBuilds(list)
    void window.ed.builds.save(list).then(setBuilds)
  }

  if (!builds) return <p className="dim">Loading builds…</p>
  if (!open) return <Start s={s} builds={builds} onOpen={setOpen} onSave={save} />
  return <Editor key={open.opened} s={s} open={open} builds={builds} onSave={save} onChange={setOpen} onClose={() => {
    setOpen(undefined)
    // Drop the ship id from the link, so "Plan a refit" on the same ship works again.
    if (arg) location.hash = 'ships-planner'
  }} />
}

// ---- start: pick a ship, a hull or a saved build ----

function Start({ s, builds, onOpen, onSave }: { s: CommanderState; builds: SavedBuild[]; onOpen: (o: Open) => void; onSave: (l: SavedBuild[]) => void }) {
  const fleet = Object.values(s.ships).filter((sh) => sh.modules.length)
  const [shipId, setShipId] = useState(String(s.currentShipId ?? fleet[0]?.id ?? ''))
  const [hull, setHull] = useState('cobramkiii')
  const [deleting, setDeleting] = useState<string>()
  const lock = rankLock(hull, s)

  const openShip = () => {
    const sh = s.ships[shipId]
    const b = sh ? fromShip(sh) : undefined
    if (sh && b) onOpen({ build: b, base: b, name: `${sh.name || shipName(sh.type)} refit`, shipId: sh.id, opened: Date.now() })
  }
  const openHull = () => {
    const b = stock(hull)
    if (b) onOpen({ build: b, base: b, name: `New ${shipName(hull)}`, opened: Date.now() })
  }
  const openSaved = (sb: SavedBuild) => {
    const b = fromSaved(sb.loadout)
    if (!b) return
    const from = sb.shipId != null ? s.ships[String(sb.shipId)] : undefined
    const base = (from && from.type.toLowerCase() === sb.loadout.Ship.toLowerCase() ? fromShip(from) : undefined) ?? stock(sb.loadout.Ship) ?? b
    onOpen({ build: b, base, name: sb.name, id: sb.id, shipId: sb.shipId, opened: Date.now() })
  }

  return (
    <>
      <h2 className="title">{builds.length ? `${builds.length} saved build${builds.length === 1 ? '' : 's'}` : 'Plan a ship build'}</h2>
      <div className="grid2">
        <div className="stack-col">
          <Panel title="Refit one of your ships">
            {fleet.length ? (
              <div className="pstart">
                <select aria-label="Your ship" value={shipId} onChange={(e) => setShipId(e.target.value)}>
                  {fleet.map((sh) => <option key={sh.id} value={sh.id}>{sh.name ? `${sh.name} (${shipName(sh.type)})` : shipName(sh.type)}</option>)}
                </select>
                <button className="btn primary" onClick={openShip}>Plan a refit</button>
              </div>
            ) : <Empty>No ship loadouts yet. Board a ship in game once and it shows here.</Empty>}
            <p className="cap">Starts from the ship's modules and real engineering. Modules it has, and modules in storage, cost nothing.</p>
          </Panel>
          <Panel title="Start from a new hull">
            <div className="pstart">
              <select aria-label="Hull" value={hull} onChange={(e) => setHull(e.target.value)}>
                {HULLS.map((h) => <option key={h.type} value={h.type}>{h.name}</option>)}
              </select>
              <button className="btn primary" onClick={openHull}>Start</button>
            </div>
            <p className="cap">{lock ? <span className="warnt">{lock}.</span> : 'Starts from the modules the shipyard fits.'}</p>
          </Panel>
        </div>
        <Panel title="Saved builds">
          {builds.length ? (
            <table>
              <thead><tr><th>Build</th><th>Hull</th><th>Saved</th><th /></tr></thead>
              <tbody>
                {builds.map((b) => (
                  <tr key={b.id}>
                    <td><button className="qrow" onClick={() => openSaved(b)}>{b.name}</button>{b.shipId != null ? <div className="dim sm">From {shipLabel(s, b.shipId)}</div> : null}</td>
                    <td>{shipName(b.loadout.Ship)}</td>
                    <td className="dim sm">{dateTime(b.savedAt)}</td>
                    <td className="r">
                      {deleting === b.id ? (
                        <span className="qdel">
                          <span className="sm">Delete this build?</span>
                          <button className="btn sm" onClick={() => onSave(builds.filter((x) => x.id !== b.id))}>Delete</button>
                          <button className="btn sm" onClick={() => setDeleting(undefined)}>Keep</button>
                        </span>
                      ) : <button className="btn sm" onClick={() => setDeleting(b.id)} aria-label={`Delete ${b.name}`}>Delete</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <Empty>No saved builds yet.</Empty>}
        </Panel>
      </div>
    </>
  )
}

// ---- editor ----

function Editor({ s, open, builds, onSave, onChange, onClose }: {
  s: CommanderState; open: Open; builds: SavedBuild[]; onSave: (l: SavedBuild[]) => void; onChange: (o: Open) => void; onClose: () => void
}) {
  const [picking, setPicking] = useState<string>()
  const [hot, setHot] = useState<string>()
  const [saved, setSaved] = useState(false)
  const [full, setFull] = useState(false)
  const b = open.build
  const f = useMemo(() => figures(b), [b])
  const base = useMemo(() => figures(open.base), [open.base])
  const changes = useMemo(() => slotChanges(open.base, b), [open.base, b])
  const from = open.shipId != null ? s.ships[String(open.shipId)] : undefined
  const sameHull = from && from.type.toLowerCase() === b.shipSymbol.toLowerCase() ? from : undefined
  const spend = useMemo(() => toSpend(b, sameHull, s), [b, sameHull, s])
  const lock = rankLock(b.shipSymbol, s)

  const update = (build: Build) => {
    setSaved(false)
    onChange({ ...open, build })
  }
  const store = (copy: boolean) => {
    const fresh = copy || !open.id
    // The app keeps 100 builds (sanitizeBuilds), so a new one past that would be lost.
    setFull(fresh && builds.length >= MAX_BUILDS)
    if (fresh && builds.length >= MAX_BUILDS) return
    const id = !copy && open.id ? open.id : `b-${Date.now().toString(36)}`
    const name = copy ? `${open.name} (copy)` : open.name
    const entry: SavedBuild = { id, name: name.trim() || 'Build', shipId: open.shipId, loadout: toSaved(b), savedAt: new Date().toISOString() }
    onSave(open.id && !copy ? builds.map((x) => (x.id === id ? entry : x)) : [...builds, entry])
    onChange({ ...open, id, name: entry.name })
    setSaved(true)
  }

  const slots = b.slots()
  const slot = picking ? slots.find((x) => x.key === picking) : undefined
  const labels = new Map(slots.map((x) => [x.key.toLowerCase(), `${slotLabel(x)}: ${x.module ? moduleLabel(x.module.symbol) : 'empty'}`]))
  const pickShape = (key: string) => setPicking(slots.find((x) => x.key.toLowerCase() === key.toLowerCase())?.key)

  return (
    <>
      <p className="crumb"><a href="#ships-planner" onClick={(e) => { e.preventDefault(); onClose() }}>Planner</a> / {open.name}</p>
      <div className="sh">
        <div>
          <h2 className="title nomb">{shipName(b.shipSymbol)} jumps {num(f.jump.max, 2)} LY with {f.shields ? `${num(f.shields.strength)} MJ shields` : 'no shields'}</h2>
          <p className="dim">
            {from ? `From ${shipLabel(s, from.id)}` : 'New hull'}
            {lock ? <> · <span className="warnt">{lock}</span></> : null}
          </p>
        </div>
        <div className="pbar">
          <input className="pname" aria-label="Build name" value={open.name} maxLength={60} onChange={(e) => { setSaved(false); onChange({ ...open, name: e.target.value }) }} />
          <button className="btn primary" onClick={() => store(false)}>{open.id ? 'Save' : 'Save build'}</button>
          {open.id ? <button className="btn" onClick={() => store(true)}>Save a copy</button> : null}
          <button className="btn" onClick={onClose}>Close</button>
          {saved ? <span className="dim sm did" role="status">Saved</span> : null}
          {full ? <span className="warnt sm" role="alert">{MAX_BUILDS} builds saved already. Delete one on the Planner first.</span> : null}
        </div>
      </div>
      <div className="grid2 plan">
        <Panel title="Modules" aside={<span className="dim sm">Prices are list prices; some stations sell cheaper</span>}>
          <Schematic ship={b.shipSymbol} hot={hot} labels={labels} onPick={pickShape} />
          {GROUPS.map((g) => {
            const rows = slots.filter((x) => groupOf(x) === g)
            if (!rows.length) return null
            return (
              <div className="grp" key={g}>
                <h3>{g}</h3>
                {rows.map((x) => <SlotRow key={x.key} b={b} slot={x} hot={x.key === hot} onHot={(on) => setHot(on ? x.key : undefined)} onPick={() => setPicking(x.key)} onChange={update} />)}
              </div>
            )
          })}
        </Panel>
        <div className="stack-col">
          <FiguresPanel f={f} spend={spend} owned={!!sameHull} />
          {changes.length || from ? <ChangesPanel f={f} base={base} changes={changes} from={from ? shipLabel(s, from.id) : 'the stock hull'} /> : null}
        </div>
      </div>
      {slot ? <Picker key={slot.key} s={s} b={b} slot={slot} except={open.shipId} onFit={(build) => { update(build); setPicking(undefined) }} onClose={() => setPicking(undefined)} /> : null}
    </>
  )
}

function SlotRow({ b, slot, hot, onHot, onPick, onChange }: {
  b: Build; slot: LoadoutSlot; hot: boolean; onHot: (on: boolean) => void; onPick: () => void; onChange: (b: Build) => void
}) {
  const m = slot.module
  const eng = m?.engineering
  const xName = eng?.ExperimentalEffect ? EXPERIMENTALS[eng.ExperimentalEffect]?.name ?? eng.ExperimentalEffect_Localised : undefined
  const fixed = !slot.removable && slot.kind !== 'core' && slot.kind !== 'armour'
  return (
    <div
      className={`mod prow${m && m.on === false ? ' off' : ''}${hot ? ' hot' : ''}`}
      onMouseEnter={() => onHot(true)}
      onMouseLeave={() => onHot(false)}
      onFocus={() => onHot(true)}
      onBlur={() => onHot(false)}
    >
      <span className="sl">{slotLabel(slot)}{slot.size && !slotLabel(slot).startsWith('Size') ? <span className="dim"> · {slot.size}</span> : null}</span>
      <span className="mn">
        {m ? moduleLabel(m.symbol) : <span className="dim">Empty</span>}
        {eng ? <span className="eng sm"> {blueprintName(eng.BlueprintName)} G{eng.Level}{xName ? <span className="x"> · {xName}</span> : null}</span> : null}
      </span>
      <span className="pctl">
        {m && slot.kind !== 'armour' ? (
          <>
            <label className="check sm" title="Power the module">
              <input type="checkbox" checked={m.on !== false} onChange={(e) => onChange(edit(b, (c) => c.setModuleEnabled(slot.key, e.target.checked)))} />
              On
            </label>
            <select aria-label={`Power priority, ${slotLabel(slot)}`} value={(m.priority ?? 0) + 1} onChange={(e) => onChange(edit(b, (c) => c.setModulePriority(slot.key, Number(e.target.value) - 1)))}>
              {[1, 2, 3, 4, 5].map((p) => <option key={p} value={p}>P{p}</option>)}
            </select>
          </>
        ) : null}
      </span>
      <span className="r">{fixed ? <span className="dim sm">Fixed</span> : <button className="btn sm" aria-haspopup="dialog" onClick={onPick}>Change</button>}</span>
    </div>
  )
}

const resist = (r: { kinetic: number; thermal: number; explosive: number }) =>
  `${Math.round(r.kinetic * 100)}% kin · ${Math.round(r.thermal * 100)}% therm · ${Math.round(r.explosive * 100)}% expl`

function FiguresPanel({ f, spend, owned }: { f: Figures; spend: number; owned: boolean }) {
  const p = f.power
  const short = p.bands.filter((x) => !x.poweredDeployed).map((x) => `P${x.priority}`)
  return (
    <Panel title="Figures" className="pfigs">
      <div className="k">
        <Fig value={credits(spend)} label="To spend" sub={owned ? 'On top of the ship and storage' : 'Hull and modules, minus storage'} />
        <Fig value={credits(f.total)} label="List price" sub={`Rebuy ${credits(f.rebuy)}`} />
        <Fig value={`${num(f.jump.max, 2)} LY`} label="Max jump" sub={`Full tank ${num(f.jump.unladen, 2)} · laden ${num(f.jump.laden, 2)}`} />
        <Fig value={`${num(f.jump.range, 0)} LY`} label="Range on a tank" sub={`${num(f.fuel, 0)} t fuel`} />
        <Fig value={f.shields ? `${num(f.shields.strength)} MJ` : 'None'} label="Shields" />
        <Fig value={num(f.armour.hitPoints)} label="Armour" />
        <Fig value={f.speed ? `${num(f.speed.speed)} m/s` : '–'} label="Top speed" sub={f.speed ? `Boost ${num(f.speed.boost)} m/s` : undefined} />
        <Fig value={`${num(f.mass.unladen, 1)} t`} label="Unladen mass" sub={`Laden ${num(f.mass.laden, 1)} t`} />
        <Fig value={`${f.cargo} t`} label="Cargo" sub={f.passengers ? `${f.passengers} passengers` : undefined} />
      </div>
      <h4>Power: {num(p.deployed, 2)} of {num(p.available, 2)} MW with hardpoints out</h4>
      <table className="sm ppow">
        <tbody>
          {p.bands.map((x) => (
            <tr key={x.priority}>
              <th>P{x.priority}</th>
              <td><Bar value={pct(x.deployedTotal, p.available)} tone={x.poweredDeployed ? 'blue' : 'red'} label={`Priority ${x.priority} and the groups above it, hardpoints deployed`} /></td>
              <td className="r">{num(x.deployed, 2)} MW</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="sm dim">
        Each bar is a group plus the groups above it, against the power plant. Retracted {num(p.retracted, 2)} MW.{' '}
        {short.length ? <span className="warnt">Short of power when deployed: {short.join(', ')} switch off.</span> : 'Every module stays powered.'}
      </p>
      <dl className="ro sm">
        {f.shields ? <div><dt>Shield resists</dt><dd>{resist(f.shields.resistances)}</dd></div> : null}
        <div><dt>Armour resists</dt><dd>{resist(f.armour.resistances)}</dd></div>
        {f.ladenSpeed ? <div><dt>Laden speed</dt><dd>{num(f.ladenSpeed.speed)} m/s, boost {num(f.ladenSpeed.boost)} m/s</dd></div> : null}
        {f.engines ? <div><dt>Engine capacitor</dt><dd>{num(f.engines.capacity, 1)} MJ, recharges {num(f.engines.recharge, 2)} MJ/s</dd></div> : null}
      </dl>
      {f.problems.length ? <ul className="pprob">{f.problems.map((x) => <li key={x}>{x}</li>)}</ul> : null}
    </Panel>
  )
}

function ChangesPanel({ f, base, changes, from }: { f: Figures; base: Figures; changes: ReturnType<typeof slotChanges>; from: string }) {
  const rows: [string, string][] = ([
    ['Jump, full tank', delta(f.jump.unladen - base.jump.unladen, 2, ' LY')],
    ['Shields', delta((f.shields?.strength ?? 0) - (base.shields?.strength ?? 0), 0, ' MJ')],
    ['Armour', delta(f.armour.hitPoints - base.armour.hitPoints, 0)],
    ['Top speed', delta((f.speed?.speed ?? 0) - (base.speed?.speed ?? 0), 0, ' m/s')],
    ['Spare power', delta(f.power.headroom - base.power.headroom, 2, ' MW')],
    ['Unladen mass', delta(f.mass.unladen - base.mass.unladen, 1, ' t')],
    ['Cargo', delta(f.cargo - base.cargo, 0, ' t')]
  ] as [string, string][]).filter(([, v]) => v)
  return (
    <Panel title={changes.length ? `${changes.length} slot${changes.length === 1 ? '' : 's'} changed from ${from}` : `Same as ${from}`}>
      {changes.length ? (
        <table className="sm">
          <tbody>
            {changes.map((c) => <tr key={c.slot}><td className="dim">{c.slot}</td><td>{c.was ?? 'Empty'}</td><td>→ {c.now ?? 'Empty'}</td></tr>)}
          </tbody>
        </table>
      ) : null}
      {rows.length ? <dl className="ro sm">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className={v.startsWith('+') === (k !== 'Unladen mass') ? 'good' : 'bad'}>{v}</dd></div>)}</dl> : null}
    </Panel>
  )
}

// ---- module picker ----

function Picker({ s, b, slot, except, onFit, onClose }: {
  s: CommanderState; b: Build; slot: LoadoutSlot; except?: number; onFit: (b: Build) => void; onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
  }, [])
  const families = useMemo(() => optionsFor(b, slot.key), [b, slot.key])
  const owned = useMemo(() => ownedModules(s, except), [s, except])
  const now = slot.module?.symbol
  const [fam, setFam] = useState(() => families.find((x) => x.options.some((o) => o.current))?.id ?? families[0]?.id)
  const [error, setError] = useState<string>()
  const family = families.find((x) => x.id === fam)

  const fit = (m: OutfittingModule | undefined) => {
    try {
      onFit(edit(b, (c) => (m ? c.setModule(slot.key, m) : c.removeModule(slot.key))))
    } catch (e) {
      setError(e instanceof Error ? e.message.replace(/^ShipLoadout\.\w+: /, '') : String(e))
    }
  }

  return (
    <dialog ref={ref} className="qdialog ppick" closedby="any" aria-label={`Modules for ${slotLabel(slot)}`} onClose={onClose}>
      <Panel
        title={`${slotLabel(slot)}${slot.size && !slotLabel(slot).startsWith('Size') ? `, size ${slot.size}` : ''}: ${now ? moduleLabel(now) : 'empty'}`}
        aside={
          <span className="qaside">
            {slot.module && slot.removable ? <button className="btn sm" onClick={() => fit(undefined)}>Empty the slot</button> : null}
            <button className="btn sm" onClick={() => ref.current?.close()}>Close</button>
          </span>
        }
      >
        {error ? <p className="warnt" role="alert">{error}</p> : null}
        {families.length > 1 ? (
          <div className="etypes" role="group" aria-label="Module types">
            {families.map((x) => (
              <button key={x.id} className="etype" aria-pressed={x.id === fam} onClick={() => setFam(x.id)}>{x.name}</button>
            ))}
          </div>
        ) : null}
        {family ? (
          <table className="sm popts">
            <thead><tr><th>Module</th><th className="r">Price</th><th className="r">Mass</th><th className="r">Power</th><th className="r">Jump</th><th /></tr></thead>
            <tbody>
              {family.options.map((o) => {
                const have = owned.get(o.module.symbol.toLowerCase())
                return (
                  <tr key={o.module.symbol} className={o.current ? 'cur' : ''}>
                    <td>{o.label}{have ? <div className="dim">{have}</div> : null}</td>
                    <td className="r">{credits(o.cost)}</td>
                    <td className="r">{delta(o.mass, 1, ' t')}</td>
                    <td className={`r ${o.power < 0 ? 'bad' : o.power > 0 ? 'good' : ''}`}>{delta(o.power, 2, ' MW')}</td>
                    <td className={`r ${o.jump < 0 ? 'bad' : o.jump > 0 ? 'good' : ''}`}>{delta(o.jump, 2, ' LY')}</td>
                    <td className="r">{o.current ? <span className="dim">Fitted</span> : <button className="btn sm" onClick={() => fit(o.module)}>Fit</button>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        ) : <Empty>Nothing fits this slot.</Empty>}
        <p className="cap">Changes are against the build as it is now. Fitting a module drops the engineering on the one it replaces.</p>
      </Panel>
    </dialog>
  )
}
