import type { CommanderState } from '@shared/types'
import { Empty, Fig, Panel } from '../components/ui'
import { credits, duration, num } from '../format'
import Sessions from './Sessions'

type Stats = Record<string, Record<string, number | string>>
const g = (st: Stats | undefined, sec: string, key: string): number => {
  const v = st?.[sec]?.[key]
  return typeof v === 'number' ? v : 0
}

export default function Career({ s, sub }: { s: CommanderState; sub: string }) {
  const subs: [string, string, number?][] = [['overview', 'Overview'], ['sessions', 'Sessions', s.sessions.length]]
  return (
    <>
      <div className="subnav" role="tablist">
        {subs.map(([id, label, n]) => (
          <a key={id} role="tab" aria-selected={sub === id} href={id === 'overview' ? '#career' : `#career-${id}`} className={sub === id ? 'on' : ''}>
            {label}{n != null ? <span className="cnt">{num(n)}</span> : null}
          </a>
        ))}
      </div>
      {sub === 'sessions' ? <Sessions s={s} /> : <Overview s={s} />}
    </>
  )
}

function Overview({ s }: { s: CommanderState }) {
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
      <Panel className="mt" title="Where you've been" aside={<a href="#map">Open the map</a>}>
        <p className="cap">{visits.length} systems in these journals. Most visited: {visits.slice(0, 3).map(([n, v]) => `${n} (${v[3]})`).join(', ')}.</p>
      </Panel>
    </>
  )
}
