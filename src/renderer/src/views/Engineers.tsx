import type { CommanderState } from '@shared/types'
import { Bar, Empty, Panel, Pips } from '../components/ui'

const ORDER: Record<string, number> = { Unlocked: 0, Invited: 1, Acquainted: 2, Known: 3 }

export default function Engineers({ s }: { s: CommanderState }) {
  const list = Object.values(s.engineers).sort((a, b) =>
    (ORDER[a.progress] ?? 9) - (ORDER[b.progress] ?? 9) || (b.rank ?? 0) - (a.rank ?? 0) || (b.rankProgress ?? 0) - (a.rankProgress ?? 0) || a.name.localeCompare(b.name))
  const unlocked = list.filter((e) => e.progress === 'Unlocked')
  const nextUp = unlocked.filter((e) => (e.rank ?? 0) < 5).sort((a, b) => (b.rankProgress ?? 0) - (a.rankProgress ?? 0))[0]

  return (
    <>
      <h2 className="title">
        {nextUp ? `${nextUp.name} is ${100 - (nextUp.rankProgress ?? 0)}% from grade ${(nextUp.rank ?? 0) + 1}` : `${unlocked.length} engineers unlocked`}
      </h2>
      <Panel className="scroll">
        {list.length ? (
          <table>
            <thead><tr><th>Engineer</th><th>Status</th><th>Grade</th><th>To next grade</th></tr></thead>
            <tbody>
              {list.map((e) => (
                <tr key={e.name} className={e.progress === 'Unlocked' ? '' : 'muted'}>
                  <td><b>{e.name}</b></td>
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
        ) : <Empty>No engineer data yet. It's written each time you log in.</Empty>}
      </Panel>
    </>
  )
}
