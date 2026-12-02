import type { CommanderState } from '@shared/types'
import { RANK_LABELS, RANK_ORDER, rankName, rankSteps, repLabel } from '@shared/ranks'
import { Bar, Empty, Panel } from '../components/ui'
import { dateTime, duration, num } from '../format'

export default function Ranks({ s }: { s: CommanderState }) {
  const tracks = RANK_ORDER.filter((k) => s.ranks[k] && !(k === 'CQC' && s.ranks[k].rank === 0))
  const closest = tracks
    .map((k) => ({ k, ...s.ranks[k] }))
    .filter((r) => rankName(r.k, r.rank + 1) !== `Rank ${r.rank + 1}`)
    .sort((a, b) => b.progress - a.progress)[0]
  const pp = s.powerplay

  return (
    <>
      <h2 className="title">
        {closest ? `${RANK_LABELS[closest.k]} is ${100 - closest.progress}% short of ${rankName(closest.k, closest.rank + 1)}` : 'Ranks'}
      </h2>
      <div className="grid2">
        <Panel>
          {tracks.length ? tracks.map((k) => {
            const r = s.ranks[k]
            const steps = rankSteps(k)
            const next = rankName(k, r.rank + 1)
            return (
              <div className="rank" key={k}>
                <div className="nm">{RANK_LABELS[k] ?? k}<small>{rankName(k, r.rank)}{next.startsWith('Rank') ? '' : ` · next ${next}`}</small></div>
                <div>
                  <div className="seg">{Array.from({ length: steps }, (_, i) => <i key={i} className={i <= r.rank ? 'f' : ''} />)}</div>
                  <Bar value={r.progress} label={`${k} progress`} />
                </div>
                <div className="pct">{r.progress}%</div>
              </div>
            )
          }) : <Empty>No rank data yet. Log in once and it appears.</Empty>}
          <p className="cap">Orange blocks are ranks earned, the blue bar is progress to the next one.</p>
        </Panel>
        <div className="stack-col">
          <Panel title="Superpower reputation">
            {Object.entries(s.reputation).map(([k, v]) => (
              <div className="rank" key={k}>
                <div className="nm">{k}<small>{repLabel(v)}</small></div>
                <Bar value={Math.max(0, v)} tone={v < 0 ? 'red' : 'blue'} label={`${k} reputation`} />
                <div className="pct">{v.toFixed(1)}</div>
              </div>
            ))}
            <p className="cap">Runs from −100 to 100. Friendly from 35, Allied from 90.</p>
          </Panel>
          <Panel title="Powerplay">
            {pp ? (
              <dl className="ro">
                <div><dt>Power</dt><dd>{pp.power}</dd></div>
                <div><dt>Merits</dt><dd>{num(pp.merits)}</dd></div>
                <div><dt>Rank (journal)</dt><dd>{pp.rank}</dd></div>
                {pp.timePledged ? <div><dt>Pledged for</dt><dd>{duration(pp.timePledged)}</dd></div> : null}
                {pp.joined ? <div><dt>Joined</dt><dd>{dateTime(pp.joined)}</dd></div> : null}
              </dl>
            ) : <Empty>Not pledged to a power.</Empty>}
          </Panel>
        </div>
      </div>
    </>
  )
}
