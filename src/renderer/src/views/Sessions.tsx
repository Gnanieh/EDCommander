import { useState } from 'react'
import type { CommanderState, Session } from '@shared/types'
import { Empty, Fig, Panel } from '../components/ui'
import { credits, dateTime, duration, num, signed } from '../format'

const PAGE = 15

const sources = (x: Session): [string, number][] => [
  ['Bounties', x.bounties],
  ['Combat bonds', x.bonds],
  [`${num(x.missions)} mission${x.missions === 1 ? '' : 's'}`, x.missionRewards],
  ['Exploration data', x.exploration],
  ['Organic data', x.organic],
  ['Trade profit', x.trade]
]

/** Credits earned from every source the journal reports; trade counts as profit, so it can take some back. */
const earned = (x: Session) => sources(x).reduce((a, [, v]) => a + v, 0)
const seconds = (x: Session) => (x.start && x.end ? Math.max(0, (Date.parse(x.end) - Date.parse(x.start)) / 1000) : 0)

/** Career → Sessions: the session you pick (the latest by default), then every ended session, newest first. */
export default function Sessions({ s }: { s: CommanderState }) {
  const [sel, setSel] = useState(0)
  const [page, setPage] = useState(0)
  const list = s.sessions
  if (!list.length) return <Empty>No ended session yet. A session is saved when you quit the game or go back to the main menu.</Empty>

  const i = Math.min(sel, list.length - 1)
  const pages = Math.ceil(list.length / PAGE)
  const pg = Math.min(page, pages - 1)
  const total = list.reduce((a, x) => a + seconds(x), 0)

  return (
    <>
      <SessionCard x={list[i]} latest={i === 0} />
      <div className="sh">
        <h3>{num(list.length)} sessions, {duration(total)} in all</h3>
      </div>
      <Panel className="scroll">
        <table className="sessions">
          <thead>
            <tr>
              <th>Started</th>
              <th className="r">Length</th>
              <th className="r">Earned</th>
              <th className="r">Jumps</th>
              <th className="r">Distance</th>
              <th className="r">Scanned</th>
              <th className="r">Mapped</th>
              <th className="r">Species</th>
              <th className="r">Missions</th>
            </tr>
          </thead>
          <tbody>
            {list.slice(pg * PAGE, pg * PAGE + PAGE).map((x, k) => {
              const n = pg * PAGE + k
              return (
                <tr key={x.start} className={n === i ? 'sel' : ''}>
                  <td><button className="qrow" aria-pressed={n === i} onClick={() => setSel(n)}>{dateTime(x.start)}</button></td>
                  <td className="r nowrap">{duration(seconds(x))}</td>
                  <td className="r nowrap"><b className="fig">{credits(earned(x))}</b></td>
                  <td className="r">{num(x.jumps)}</td>
                  <td className="r nowrap">{num(x.distance)} LY</td>
                  <td className="r">{num(x.scans)}</td>
                  <td className="r">{num(x.mapped)}</td>
                  <td className="r">{num(x.samples)}</td>
                  <td className="r">{num(x.missions)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Panel>
      {pages > 1 ? (
        <nav className="pager" aria-label="Session pages">
          <button className="btn sm" onClick={() => setPage(pg - 1)} disabled={pg === 0}>Newer</button>
          <span className="dim sm">Page {pg + 1} of {pages}</span>
          <button className="btn sm" onClick={() => setPage(pg + 1)} disabled={pg >= pages - 1}>Older</button>
        </nav>
      ) : null}
      <p className="cap">
        Built from your journals: a session runs from login to quitting, going back to the main menu, or the last event before a crash.
        The session you're in now shows on the HUD. Credits at the end come from your next login, because the journal gives your balance only then.
      </p>
    </>
  )
}

function SessionCard({ x, latest }: { x: Session; latest: boolean }) {
  const e = earned(x)
  const len = duration(seconds(x))
  const when = latest ? 'Your last session' : `The session on ${dateTime(x.start)}`
  const title = e > 0 ? `${when} earned ${credits(e)} in ${len}` : `${when} lasted ${len}`
  const paid = sources(x).filter(([, v]) => v !== 0).sort((a, b) => b[1] - a[1])
  const max = Math.max(1, ...paid.map(([, v]) => Math.abs(v)))
  const change = x.endCredits != null && x.startCredits != null ? x.endCredits - x.startCredits : undefined
  return (
    <>
      <h2 className="title">{title}</h2>
      <div className="grid2">
        <Panel title="Credits by source" aside={<span className="dim sm">{dateTime(x.start)} to {dateTime(x.end)}</span>}>
          {paid.length ? paid.map(([k, v], n) => (
            <div className="hbar" key={k}>
              <span>{k}</span>
              <div className="t"><i className={n ? 'q' : ''} style={{ width: `${Math.max((Math.abs(v) / max) * 100, 0.6)}%` }} /></div>
              <b>{credits(v)}</b>
            </div>
          )) : <Empty>No credits earned in this session.</Empty>}
          <p className="cap">
            {change != null ? `Your balance went from ${credits(x.startCredits)} to ${credits(x.endCredits)} (${signed(change)}), purchases included.` : 'Your balance at the end shows after your next login.'}
          </p>
        </Panel>
        <Panel title="What you did">
          <div className="tiles">
            <Fig value={len} label="Played" />
            <Fig value={num(x.jumps)} label="Jumps" />
            <Fig value={`${num(x.distance, 1)} LY`} label="Distance" />
            <Fig value={num(x.scans)} label="Bodies scanned" />
            <Fig value={num(x.mapped)} label="Bodies mapped" />
            <Fig value={num(x.samples)} label="Species analysed" />
            <Fig value={num(x.missions)} label="Missions" />
            {x.materials ? <Fig value={num(x.materials)} label="Materials picked up" /> : null}
            {x.merits ? <Fig value={num(x.merits)} label="Merits" /> : null}
          </div>
        </Panel>
      </div>
    </>
  )
}
