import type { Build, CommanderState } from '@shared/types'
import { activeBuilds, buildName, buildNeeds, type BuildNeeds } from '@shared/colony'
import { shipName } from '@shared/names'
import { Bar, Empty, ExtLinks, Fig, Panel } from '../components/ui'
import { ago, dateTime, num } from '../format'

const trips = (n: number) => `${num(n)} trip${n === 1 ? '' : 's'}`

function heading(s: CommanderState, active: Build[], first?: BuildNeeds): string {
  const all = Object.keys(s.builds).length
  if (!all) return 'No construction sites yet'
  if (!active.length || !first) return `All ${num(all)} of your builds are finished`
  const b = active[0]
  if (!b.goods.length) return `${buildName(b, s)} is waiting for its first depot reading`
  const cur = s.currentShipId != null ? s.ships[String(s.currentShipId)] : undefined
  const more = active.length > 1 ? ` (and ${num(active.length - 1)} more build${active.length > 2 ? 's' : ''})` : ''
  if (!first.left) return `${buildName(b, s)} has everything it needs${more}`
  const t = first.trips != null && cur ? `: ${trips(first.trips)} in your ${shipName(cur.type)}` : ''
  return `${buildName(b, s)} needs ${num(first.left)} t more${t}${more}`
}

function BuildPanel({ b, n, s, now }: { b: Build; n: BuildNeeds; s: CommanderState; now: number }) {
  const system = s.stations[String(b.marketId)]?.system
  const mine = Object.values(b.contributed).reduce((a, v) => a + v, 0)
  const pct = Math.round(b.progress * 100)
  return (
    <Panel className="mb" title={buildName(b, s)} aside={<span className="dim sm">Read {ago(b.updatedAt, now)}</span>}>
      <p className="where">{system ? <>In <b>{system}</b> · </> : null}first seen {dateTime(b.firstSeen)}</p>
      {system ? <div className="stn-links"><span className="dim sm">System</span><ExtLinks name={system} kind="system" /></div> : null}
      <div className="inline-bar bld-bar">
        <Bar value={pct} tone="orange" label="Construction progress" />
        <b className="r">{pct}%</b>
      </div>
      <div className="tiles mb">
        <Fig value={`${num(n.left)} t`} label="Still needed" sub={`of ${num(n.required)} t`} />
        <Fig value={n.trips != null ? num(n.trips) : '–'} label="Trips left" sub={n.cap ? `${num(n.cap)} t a load` : 'No cargo capacity known'} />
        <Fig value={`${num(n.inHold)} t`} label="In your hold" sub="that it needs" />
        <Fig value={`${num(mine)} t`} label="You delivered" />
      </div>
      {n.goods.length ? (
        <div className="scroll">
          <table className="stations">
            <thead><tr><th>Commodity</th><th className="r">Needed</th><th className="r">Delivered</th><th className="r">Left</th><th className="r">In hold</th><th className="r">By you</th></tr></thead>
            <tbody>
              {n.goods.map((g) => (
                <tr key={g.name} className={g.left ? '' : 'muted'}>
                  <td><b>{g.label}</b>{g.left ? null : <span className="chip ok tiny">Done</span>}</td>
                  <td className="r">{num(g.required)}</td>
                  <td className="r">{num(g.provided)}</td>
                  <td className="r"><b className="fig">{num(g.left)}</b></td>
                  <td className="r">{g.inHold ? <b className={g.inHold >= g.left && g.left ? 'up' : ''}>{num(g.inHold)}</b> : '–'}</td>
                  <td className="r">{g.mine ? num(g.mine) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty>Dock at the site: the game writes what it needs while you're docked there.</Empty>}
    </Panel>
  )
}

export default function Colony({ s, now }: { s: CommanderState; now: number }) {
  const active = activeBuilds(s)
  const needs = active.map((b) => buildNeeds(b, s))
  const finished = Object.values(s.builds)
    .filter((b) => b.complete || b.failed)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))

  return (
    <>
      <h2 className="title">{heading(s, active, needs[0])}</h2>
      {!active.length && !finished.length ? (
        <Empty>Dock at a colonisation construction site and it shows up here: the goods it still needs, what you carry of them and the trips left in the ship you fly.</Empty>
      ) : null}
      {active.map((b, i) => <BuildPanel key={b.marketId} b={b} n={needs[i]} s={s} now={now} />)}
      {finished.length ? (
        <>
          <div className="sh"><h3>Finished builds</h3></div>
          <Panel className="scroll mb">
            <table className="stations">
              <thead><tr><th>Site</th><th>System</th><th>Result</th><th>Last read</th></tr></thead>
              <tbody>
                {finished.map((b) => (
                  <tr key={b.marketId}>
                    <td><b>{buildName(b, s)}</b></td>
                    <td>{s.stations[String(b.marketId)]?.system ?? <span className="dim">–</span>}</td>
                    <td>{b.complete ? <span className="chip ok">Complete</span> : <span className="chip bad">Failed</span>}</td>
                    <td className="nowrap">{dateTime(b.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </>
      ) : null}
      <p className="cap">
        Read from the game's construction depot reports, which it writes every 15 seconds while you're docked at a site, and from your deliveries. Deliveries by other commanders show after your next visit. Find where to buy each commodity on Inara or Spansh. These journal events aren't checked against real play yet: if a figure looks wrong, please report it.
      </p>
    </>
  )
}
