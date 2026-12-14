import { useState, type ReactNode } from 'react'
import { STATUS_HELP, STATUS_LABEL, TIPS, TIP_CATEGORIES, parseInline, searchTips, type Tip, type TipBlock, type TipStatus } from '@shared/tips'
import { Empty } from '../components/ui'

const CHIP: Record<TipStatus, string> = { current: 'ok', check: 'warn', old: 'bad' }
const LABEL = Object.fromEntries(TIP_CATEGORIES)

/** Tip text with its **bold**, `code` and links; links open in the browser. */
function Text({ s }: { s: string }) {
  return (
    <>
      {parseInline(s).map((x, i) =>
        x.t === 'link' ? <a key={i} href={x.href} target="_blank" rel="noreferrer">{x.s}</a>
        : x.t === 'b' ? <b key={i}>{x.s}</b>
        : x.t === 'code' ? <code key={i}>{x.s}</code>
        : x.s
      )}
    </>
  )
}

function Block({ b }: { b: TipBlock }) {
  if ('p' in b) return <p><Text s={b.p} /></p>
  if ('ul' in b) return <ul>{b.ul.map((x, i) => <li key={i}><Text s={x} /></li>)}</ul>
  return <ol>{b.ol.map((x, i) => <li key={i}><Text s={x} /></li>)}</ol>
}

function Status({ status }: { status: TipStatus }) {
  return <span className={`chip ${CHIP[status]}`} title={STATUS_HELP[status]}>{STATUS_LABEL[status]}</span>
}

function TipCard({ t, showCategory }: { t: Tip; showCategory?: boolean }) {
  const facts: [string, ReactNode][] = []
  if (t.rate) facts.push(['Rate', <Text s={t.rate} />])
  if (t.note) facts.push(['Note', <Text s={t.note} />])
  if (t.source) facts.push(['Source', <Text s={t.source} />])
  if (t.confirmed) facts.push(['Last confirmed', <Text s={t.confirmed} />])
  return (
    <article className="panel tip" id={`tip-${t.id}`}>
      <header className="tip-h">
        <h3>{t.title}</h3>
        <Status status={t.status} />
      </header>
      {showCategory ? <p className="tip-cat">{LABEL[t.category]}{t.group ? ` · ${t.group}` : ''}</p> : null}
      <div className="tip-b">{t.body.map((b, i) => <Block key={i} b={b} />)}</div>
      {facts.length ? (
        <dl className="tip-f">
          {facts.map(([k, v]) => (
            <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
      ) : null}
    </article>
  )
}

function Patched() {
  return (
    <section className="panel">
      <p className="dim tip-intro">Methods that were removed or changed. Older guides may still recommend them.</p>
      <div className="scroll">
        <table className="tip-t">
          <thead><tr><th>What</th><th>What changed</th><th>When</th><th>Source</th></tr></thead>
          <tbody>
            {TIPS.patched.map((p) => (
              <tr key={p.what}>
                <td><b>{p.what}</b></td>
                <td><Text s={p.change} /></td>
                <td className="nw">{p.when}</td>
                <td><Text s={p.source} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function Grouped({ tips }: { tips: Tip[] }) {
  const groups = [...new Set(tips.map((t) => t.group ?? ''))]
  return (
    <>
      {groups.map((g) => (
        <section key={g || 'all'} className="tip-g">
          {g ? <h3 className="tip-gh">{g}</h3> : null}
          <div className="tips">
            {tips.filter((t) => (t.group ?? '') === g).map((t) => <TipCard key={t.id} t={t} />)}
          </div>
        </section>
      ))}
    </>
  )
}

export default function Tips({ sub }: { sub: string }) {
  const [q, setQ] = useState('')
  const cat = LABEL[sub] ? sub : 'recent'
  const counts: Record<string, number> = { patched: TIPS.patched.length }
  for (const t of TIPS.tips) counts[t.category] = (counts[t.category] ?? 0) + 1
  const found = q.trim() ? searchTips(TIPS.tips, q) : undefined
  const inCat = TIPS.tips.filter((t) => t.category === cat)
  const checks = inCat.filter((t) => t.status !== 'current').length

  return (
    <>
      <div className="subnav" role="tablist">
        {TIP_CATEGORIES.map(([id, label]) => (
          <a key={id} role="tab" aria-selected={!found && cat === id} href={id === 'recent' ? '#tips' : `#tips-${id}`} className={!found && cat === id ? 'on' : ''} onClick={() => setQ('')}>
            {label} <span className="cnt">{counts[id] ?? 0}</span>
          </a>
        ))}
      </div>
      <div className="sh">
        <h2 className="title nomb">
          {found ? `${found.length} tip${found.length === 1 ? '' : 's'} match “${q.trim()}”` : LABEL[cat]}
        </h2>
        <div className="controls">
          <input id="tips-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search all tips" autoComplete="off" aria-label="Search all tips" />
        </div>
      </div>
      {cat === 'patched' && !found ? null : <p className="cap tip-legend">
        <Status status="current" /> {STATUS_HELP.current}. <Status status="check" /> {STATUS_HELP.check}.
        {' '}Rates are player claims, not measurements. Researched {TIPS.researched}.
        {!found && checks ? ` ${checks} of ${inCat.length} tips here need checking.` : ''}
      </p>}
      {found ? (
        found.length ? <div className="tips">{found.map((t) => <TipCard key={t.id} t={t} showCategory />)}</div> : <Empty>No tip matches that search.</Empty>
      ) : cat === 'patched' ? <Patched /> : <Grouped tips={inCat} />}
    </>
  )
}
