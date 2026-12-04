import type { CommanderState, Mission } from '@shared/types'
import { Empty, Fig, Panel } from '../components/ui'
import { credits, dateTime, num, timeLeft } from '../format'
import Quests from './Quests'

const SOON = 2 * 3600_000

type Row = { m: Mission; left?: number; expired: boolean; here: boolean }

function details(m: Mission): string[] {
  const out: string[] = []
  if (m.passengers) {
    const p = m.passengers
    const who = p.count ? `${p.count} ${(p.type ?? 'passenger').toLowerCase()}${p.count === 1 ? '' : 's'}` : 'Passengers'
    out.push(`${who}${p.vip ? ' · VIP' : ''}${p.wanted ? ' · wanted' : ''}`)
  }
  if (m.cargo) out.push(`${m.cargo.delivered != null ? `${num(m.cargo.delivered)} of ` : ''}${num(m.cargo.count)} t ${m.cargo.commodity}`)
  if (m.kills) {
    const k = m.kills
    // The localised name usually already says who to kill; only add what it doesn't.
    if (k.count) out.push(`${k.count} kills${k.faction && !m.name.includes(k.faction) ? ` · ${k.faction}` : ''}`)
    else if (k.target) out.push(`Target: ${k.target}${k.targetType ? ` (${k.targetType})` : ''}${k.faction ? ` · ${k.faction}` : ''}`)
  }
  if (m.wing) out.push('Wing')
  return out
}

function heading(rows: Row[]): string {
  const open = rows.filter((r) => r.m.state !== 'failed' && !r.expired)
  const soon = open.filter((r) => r.left != null && r.left < SOON)
  const ready = open.filter((r) => r.m.state === 'complete')
  const expired = rows.filter((r) => r.expired && r.m.state !== 'failed')
  const n = (x: number, w: string) => `${x} ${w}${x === 1 ? '' : 's'}`
  if (!rows.length) return 'No active missions'
  if (soon.length) return `${n(soon.length, 'mission')} expire${soon.length === 1 ? 's' : ''} in under 2 h`
  if (ready.length) {
    const here = ready.filter((r) => r.here).length
    return here ? `${n(here, 'mission')} ready to hand in here` : `${n(ready.length, 'mission')} ready to hand in`
  }
  if (expired.length) return `${n(expired.length, 'mission')} ${expired.length === 1 ? 'has' : 'have'} expired`
  if (open.length) {
    const next = open.find((r) => r.left != null)
    return next ? `Next mission expires in ${timeLeft(next.left!)}` : `${n(open.length, 'active mission')}`
  }
  return `${n(rows.length, 'failed mission')} still listed`
}

export default function MissionsPage({ s, now, sub }: { s: CommanderState; now: number; sub: string }) {
  const open = Object.values(s.missions).filter((m) => m.state !== 'failed').length
  const subs: [string, string, string, string?][] = [['active', 'Active missions', '#missions', num(open)], ['quests', 'Personal quests', '#missions-quests']]
  return (
    <>
      <div className="subnav" role="tablist">
        {subs.map(([id, label, href, cnt]) => (
          <a key={id} role="tab" aria-selected={sub === id} href={href} className={sub === id ? 'on' : ''}>
            {label}{cnt != null ? <span className="cnt">{cnt}</span> : null}
          </a>
        ))}
      </div>
      {sub === 'quests' ? <Quests s={s} /> : <Missions s={s} now={now} />}
    </>
  )
}

/** Missions a wingmate shares belong to them: the game never writes them to your journal. */
function WingNote({ s }: { s: CommanderState }) {
  if (!s.wing || !s.gameRunning) return null
  const who = s.wing.members
  const names = who.length ? who.join(', ') : 'your wing'
  return (
    <p className="wingnote" role="note">
      <span className="chip info tiny nom">Wing</span>
      {who.length ? <>In a wing with <b>{names}</b>. </> : <>In a wing. </>}
      Missions {who.length === 1 ? `${names} shares` : 'wingmates share'} with you aren't written to your journal, so they can't show here. Missions you accept yourself, wing missions included, do.
    </p>
  )
}

function Missions({ s, now }: { s: CommanderState; now: number }) {
  const sys = s.location.system
  const rows: Row[] = Object.values(s.missions)
    .map((m) => {
      const left = m.expiry ? Date.parse(m.expiry) - now : undefined
      return { m, left, expired: left != null && left <= 0, here: !!sys && m.system === sys }
    })
    .sort((a, b) => (a.m.state === 'failed' ? 1 : 0) - (b.m.state === 'failed' ? 1 : 0) || (a.left ?? Infinity) - (b.left ?? Infinity) || a.m.id - b.m.id)

  const live = rows.filter((r) => r.m.state !== 'failed' && !r.expired)
  const total = live.reduce((a, r) => a + (r.m.reward ?? 0), 0)

  return (
    <>
      <h2 className="title">{heading(rows)}</h2>
      <WingNote s={s} />
      {rows.length ? (
        <>
          <Panel className="mb">
            <div className="tiles">
              <Fig value={num(live.length)} label="Open missions" />
              <Fig value={credits(total)} label="Total reward" />
              <Fig value={num(live.filter((r) => r.m.state === 'complete').length)} label="Ready to hand in" />
              <Fig value={num(live.filter((r) => r.here).length)} label={sys ? `In ${sys}` : 'In this system'} />
            </div>
          </Panel>
          <Panel className="scroll">
            <table className="missions">
              <thead><tr><th>Mission</th><th>Destination</th><th>Time left</th><th className="r">Reward</th></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const { m } = r
                  const d = details(m)
                  const dead = r.expired || m.state === 'failed'
                  return (
                    <tr key={m.id} className={dead ? 'muted' : r.here ? 'here' : ''}>
                      <td>
                        <b>{m.name}</b>
                        {m.state === 'complete' ? <span className="chip ok tiny">Hand in</span> : null}
                        {m.state === 'failed' ? <span className="chip bad tiny">Failed</span> : null}
                        <div className="dim sm">{[m.faction, ...d].filter(Boolean).join(' · ')}</div>
                      </td>
                      <td>
                        {m.system ? (
                          <>
                            {m.system}
                            {r.here ? <span className="chip info tiny">Here</span> : null}
                            {m.station ? <div className="dim sm">{m.station}</div> : null}
                          </>
                        ) : <span className="dim">–</span>}
                      </td>
                      <td className="nowrap">
                        {m.state === 'failed' ? <span className="dim">–</span>
                          : r.expired ? <span className="chip bad tiny nom">Expired</span>
                          : r.left != null ? (
                            <>
                              <span className={r.left < SOON ? 'soon' : ''}>{timeLeft(r.left)}</span>
                              <div className="dim sm">{dateTime(m.expiry)}</div>
                            </>
                          ) : <span className="dim">–</span>}
                      </td>
                      <td className="r nowrap"><b className="fig">{credits(m.reward)}</b></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </Panel>
          <p className="cap">Missions come from your journals: accepted, redirected and handed in. The list is checked against the game's own list each time you log in.</p>
        </>
      ) : (
        <Empty>No missions on the board. Accepted missions show up here as soon as the game writes them to the journal.</Empty>
      )}
    </>
  )
}
