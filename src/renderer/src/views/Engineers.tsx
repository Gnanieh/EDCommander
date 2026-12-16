import { Fragment, useEffect, useRef, useState } from 'react'
import type { CommanderState, Engineer } from '@shared/types'
import { MATERIALS } from '@shared/names'
import {
  BLUEPRINTS, EXPERIMENTALS, MODULE_TYPES, SHIP_ENGINEERS, acceptedExperimental, engineerOffers, gradesOf, heldOf, moduleOffer, shipEngineer,
  type Cost, type Pin
} from '@shared/engineering'
import { Bar, Empty, Panel, Pips } from '../components/ui'

const ORDER: Record<string, number> = { Unlocked: 0, Invited: 1, Acquainted: 2, Known: 3, Unknown: 4 }

export default function Engineers({ s }: { s: CommanderState }) {
  const [sel, setSel] = useState<string>()
  // Ship engineers the journal doesn't name yet still get a row, so every planner is one click away.
  const known = Object.values(s.engineers)
  const named = new Set(known.map((e) => shipEngineer(e.name)))
  const all: Engineer[] = [...known, ...SHIP_ENGINEERS.filter((n) => !named.has(n)).map((name) => ({ name, progress: 'Unknown' }))]
  const list = all.sort((a, b) =>
    (ORDER[a.progress] ?? 9) - (ORDER[b.progress] ?? 9) || (b.rank ?? 0) - (a.rank ?? 0) || (b.rankProgress ?? 0) - (a.rankProgress ?? 0) || a.name.localeCompare(b.name))
  const unlocked = list.filter((e) => e.progress === 'Unlocked')
  const nextUp = unlocked.filter((e) => (e.rank ?? 0) < 5).sort((a, b) => (b.rankProgress ?? 0) - (a.rankProgress ?? 0))[0]
  const open = list.find((e) => e.name === sel)

  return (
    <>
      <h2 className="title">
        {nextUp ? `${nextUp.name} is ${100 - (nextUp.rankProgress ?? 0)}% from grade ${(nextUp.rank ?? 0) + 1}` : `${unlocked.length} engineers unlocked`}
      </h2>
      <Panel className="scroll" aside={<span className="dim sm">Pick a ship engineer to see what they engineer</span>}>
        {known.length ? null : <Empty>No engineer data yet. It's written each time you log in.</Empty>}
        <table>
          <thead><tr><th>Engineer</th><th>Status</th><th>Grade</th><th>To next grade</th></tr></thead>
          <tbody>
            {list.map((e) => (
              <tr key={e.name} className={e.progress === 'Unlocked' ? '' : 'muted'}>
                <td>
                  {shipEngineer(e.name)
                    ? <button className="qrow" aria-haspopup="dialog" onClick={() => setSel(e.name)}>{e.name}</button>
                    : <><b>{e.name}</b><span className="chip info tiny">On foot</span></>}
                </td>
                <td><span className={`tag ${e.progress === 'Unlocked' ? '' : 'quiet'}`}>{e.progress}</span></td>
                <td className="nowrap">{e.rank != null ? <><Pips n={e.rank} />G{e.rank}</> : '–'}</td>
                <td className="w30">
                  {e.progress === 'Unlocked' && (e.rank ?? 0) < 5 ? (
                    <div className="inline-bar"><Bar value={e.rankProgress ?? 0} label={`${e.name} progress`} /><span className="dim">{e.rankProgress ?? 0}%</span></div>
                  ) : e.rank === 5 ? <span className="dim">Max grade</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      {open ? <EngineerDialog key={open.name} s={s} e={open} onClose={() => setSel(undefined)} /> : null}
    </>
  )
}

const matName = (sym: string) => MATERIALS[sym]?.name ?? sym
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

/** "1 Arsenic (12) · 1 Chemical Manipulators (0)": what one roll costs, with what you hold. */
function Costs({ s, cost }: { s: CommanderState; cost: Cost }) {
  return (
    <>
      {Object.entries(cost).map(([sym, n], i) => {
        const held = heldOf(s, sym)
        return (
          <Fragment key={sym}>
            {i ? ' · ' : ''}<span className={held < n ? 'short' : undefined}>{n} {matName(sym)} <span className="dim">({held})</span></span>
          </Fragment>
        )
      })}
    </>
  )
}

function EngineerDialog({ s, e, onClose }: { s: CommanderState; e: Engineer; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  // Modal, as the quest popup: the browser handles Esc, the backdrop click, focus and stacking.
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
  }, [])
  const [type, setType] = useState<string>()
  const [x, setX] = useState('')
  const [pins, setPins] = useState<Pin[]>()
  useEffect(() => {
    let alive = true
    void window.ed.pins.get().then((p) => alive && setPins(p))
    return () => {
      alive = false
    }
  }, [])

  const offers = engineerOffers(e.name)
  const top = Math.max(0, ...offers.map((o) => o.top))
  const offer = type ? moduleOffer(e.name, type) : undefined
  const unlocked = e.progress === 'Unlocked'

  const choose = (t: string) => {
    setType(t === type ? undefined : t)
    setX('')
  }
  const pin = (blueprint: string, grade: number) => {
    if (!pins) return
    const experimental = x ? acceptedExperimental(blueprint, x) : undefined
    const next = [...pins, { id: `p-${Date.now().toString(36)}`, blueprint, grade, experimental }]
    setPins(next)
    void window.ed.pins.save(next)
  }

  return (
    <dialog ref={ref} className="qdialog eplan" closedby="any" aria-label={`${e.name}: what they engineer`} onClose={onClose}>
      <Panel
        title={`${e.name} engineers ${plural(offers.length, 'module type')}, up to G${top}`}
        aside={
          <span className="qaside">
            <span className={`tag${unlocked ? '' : ' quiet'}`}>{unlocked ? `Unlocked · G${e.rank ?? 0}` : `Locked · ${e.progress}`}</span>
            <button className="btn sm" onClick={() => ref.current?.close()}>Close</button>
          </span>
        }
      >
        <p className="sm dim">
          {!unlocked
            ? 'Unlock this engineer before you can roll these blueprints.'
            : (e.rank ?? 0) < 5 ? `You can roll up to G${e.rank ?? 0} with them now. Higher grades need more reputation.` : 'You can roll every grade they offer.'}
        </p>
        <div className="etypes" role="group" aria-label="Module types">
          {offers.map((o) => (
            <button key={o.type} className="etype" aria-pressed={o.type === type} onClick={() => choose(o.type)}>
              <Pips n={o.top} />{o.name}
            </button>
          ))}
        </div>
        {type && offer ? (
          <div className="eoffer">
            <div className="ph">
              <h3>{MODULE_TYPES[type].name}: {plural(offer.blueprints.length, 'blueprint')}</h3>
              {offer.x.length ? (
                <label className="sm">
                  <span className="dim">Pin with experimental </span>
                  <select value={x} onChange={(ev) => setX(ev.target.value)}>
                    <option value="">None</option>
                    {offer.x.map((k) => <option key={k} value={k}>{EXPERIMENTALS[k].name}</option>)}
                  </select>
                </label>
              ) : null}
            </div>
            <ul className="ebps">
              {offer.blueprints.map((b) => {
                const pinned = pins?.some((p) => p.blueprint === b.blueprint && p.grade === b.top)
                return (
                  <li key={b.blueprint}>
                    <div className="ebp-h">
                      <span className="eng"><Pips n={b.top} />{BLUEPRINTS[b.blueprint].name}</span>
                      <span className="dim sm">up to G{b.top}</span>
                      <button className="btn sm" disabled={!pins || pinned} onClick={() => pin(b.blueprint, b.top)}>{pinned ? 'Pinned' : `Pin G${b.top}`}</button>
                    </div>
                    <table className="ecost">
                      <tbody>
                        {gradesOf(b.blueprint).filter((g) => g <= b.top).map((g) => (
                          <tr key={g}><th scope="row">G{g}</th><td className="sm"><Costs s={s} cost={BLUEPRINTS[b.blueprint].grades[g]} /></td></tr>
                        ))}
                      </tbody>
                    </table>
                  </li>
                )
              })}
            </ul>
            <h3 className="mt">Experimental effects</h3>
            {offer.x.length ? (
              <table className="ecost">
                <tbody>
                  {offer.x.map((k) => (
                    <tr key={k}><th scope="row">{EXPERIMENTALS[k].name}</th><td className="sm"><Costs s={s} cost={EXPERIMENTALS[k].cost} /></td></tr>
                  ))}
                </tbody>
              </table>
            ) : <Empty>coriolis-data lists no experimental effects for this module type.</Empty>}
          </div>
        ) : <Empty>Pick a module type to see its blueprints, the materials per grade and its experimental effects.</Empty>}
        <div className="qfoot">
          <span className="dim sm">Materials per roll, with what you hold in brackets. Sources: coriolis-data, and Almanac-Core for experimental recipes. Pins add to the <a href="#inventory-trader">Material trader</a> shopping list.</span>
        </div>
      </Panel>
    </dialog>
  )
}
