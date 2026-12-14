import { useState } from 'react'
import { nextRow, type Route as SpanshRoute, type RouteRow } from '@shared/route'
import { Empty, ExtLinks, Fig, Panel } from '../components/ui'
import { credits, dateTime, num } from '../format'

const PAGE = 25
const UNIT = { bio: ['target', 'targets'], body: ['body', 'bodies'], system: ['system', 'systems'] } as const

const plural = (n: number, kind: SpanshRoute['kind']) => `${num(n)} ${UNIT[kind][n === 1 ? 0 : 1]}`
const where = (r: RouteRow) => r.body ?? r.system

/** CSV cells are text: numbers get grouping, values credits, arrival distances ls. */
function cell(column: string, v: string): string {
  if (!v || !/^-?\d+(\.\d+)?$/.test(v)) return v || '–'
  const n = Number(v)
  if (/value/i.test(column)) return credits(n)
  if (/distance to arrival/i.test(column)) return `${num(n)} ls`
  if (/\(ly\)/i.test(column)) return `${num(n, Number.isInteger(n) ? 0 : 1)} Ly`
  return num(n, Number.isInteger(n) || Math.abs(n) >= 100 ? 0 : 2)
}

function heading(r: SpanshRoute, done: number, next?: RouteRow): string {
  if (!next) return `You finished ${r.name}: all ${plural(r.rows.length, r.kind)} done`
  return `${num(done)} of ${plural(r.rows.length, r.kind)} done · next: ${where(next)}`
}

export default function Route({ route }: { route?: SpanshRoute }) {
  const [error, setError] = useState<string>()
  const [copied, setCopied] = useState<string>()
  const [page, setPage] = useState<number>()

  const doImport = async (how: 'import' | 'paste') => {
    setError(undefined)
    const res = await window.ed.route[how]()
    if (res.error) setError(res.error)
    else if (res.route) setPage(undefined)
  }
  const importBtn = (primary: boolean) => (
    <span className="rt-imp">
      <button className={`btn sm${primary ? ' primary' : ''}`} onClick={() => void doImport('import')} title="Pick the CSV you downloaded from a Spansh route, or an EDGalaxy results page you saved. It replaces the current route.">
        Import Spansh CSV
      </button>
      <button className="btn sm" onClick={() => void doImport('paste')} title="Select the results table on EDGalaxy.net, copy it, then click here. It replaces the current route.">
        Paste EDGalaxy table
      </button>
    </span>
  )
  const err = error ? <p className="bad sm" role="alert">{error}</p> : null

  if (!route) {
    return (
      <>
        <h2 className="title">No route imported</h2>
        <Empty>Plot a route on Spansh (exobiology, neutron, road to riches, fleet carrier or any other), choose Download as CSV, then import the file here. Or select a results table on EDGalaxy.net, copy it and paste it here. Rows tick themselves off from your journals.</Empty>
        {importBtn(true)}
        {err}
      </>
    )
  }

  const ni = nextRow(route)
  const next = ni >= 0 ? route.rows[ni] : undefined
  const done = route.rows.filter((r) => r.done).length
  const left = route.rows.filter((r) => !r.done)
  const sysCol = route.columns.findIndex((c) => /^system name$/i.test(c.trim()))
  const valueCol = route.columns.findIndex((c) => /value/i.test(c))
  const valueLeft = valueCol >= 0 ? left.reduce((a, r) => a + (Number(r.cells[valueCol]) || 0), 0) : 0
  const shownCols = route.columns.map((c, i) => [c, i] as const).filter(([, i]) => i !== sysCol)

  const pages = Math.max(1, Math.ceil(route.rows.length / PAGE))
  const pg = Math.min(page ?? Math.floor(Math.max(ni, 0) / PAGE), pages - 1)
  const visible = route.rows.slice(pg * PAGE, pg * PAGE + PAGE)

  const copy = async () => {
    if (!next) return
    await navigator.clipboard.writeText(next.system)
    setCopied(next.system)
  }

  return (
    <>
      <h2 className="title">{heading(route, done, next)}</h2>
      <div className="stn-top mb">
        <Panel className="rt-next" title={<span className="tag big">{next ? 'Next target' : 'Route finished'}</span>} aside={<span className="dim sm">{route.name}</span>}>
          {next ? (
            <>
              <h2 className="sys">{next.system}</h2>
              {next.body || next.species ? <p className="where">{[next.body, next.species].filter(Boolean).join(' · ')}</p> : null}
              <div className="rt-act">
                <button className="btn sm primary" onClick={() => void copy()} title="Copies the system name, to paste into the galaxy map search">
                  {copied === next.system ? 'Copied' : 'Copy system'}
                </button>
                <ExtLinks name={next.system} kind="system" />
              </div>
              <dl className="ro facts">
                {shownCols.filter(([c]) => !/^(body name|landmark subtype)$/i.test(c.trim())).map(([c, i]) => <div key={c}><dt>{c}</dt><dd>{cell(c, next.cells[i])}</dd></div>)}
              </dl>
            </>
          ) : <Empty>Every row is done. Import a new route to carry on.</Empty>}
        </Panel>
        <Panel className="stn-figs" aside={importBtn(false)}>
          <div className="tiles">
            <Fig value={num(done)} label="Done" sub={`of ${num(route.rows.length)}`} />
            <Fig value={num(new Set(left.map((r) => r.system)).size)} label="Systems left" />
            {valueCol >= 0 ? <Fig value={credits(valueLeft)} label="Value left" sub={/^value$/i.test(route.columns[valueCol].trim()) ? undefined : route.columns[valueCol]} /> : null}
          </div>
          {err}
        </Panel>
      </div>

      <Panel className="scroll">
        <table className="route">
          <thead>
            <tr>
              <th>Done</th>
              <th>System</th>
              {shownCols.map(([c]) => <th key={c}>{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {visible.map((r, k) => {
              const i = pg * PAGE + k
              return (
                <tr key={i} className={r.done ? 'muted' : i === ni ? 'here' : ''}>
                  <td>
                    <input
                      type="checkbox"
                      checked={!!r.done}
                      onChange={(e) => void window.ed.route.tick(i, e.target.checked)}
                      aria-label={`${where(r)} done`}
                      title={r.done ? `Done ${dateTime(r.done)}${r.manual ? ' (ticked by hand)' : ''}` : r.manual ? 'Unticked by hand: the journal no longer ticks it' : 'Ticks itself from your journal'}
                    />
                  </td>
                  <td>{r.system}</td>
                  {shownCols.map(([c, ci]) => <td key={c} className={/^-?\d/.test(r.cells[ci]) ? 'r nowrap' : ''}>{cell(c, r.cells[ci])}</td>)}
                </tr>
              )
            })}
          </tbody>
        </table>
      </Panel>
      {pages > 1 ? (
        <nav className="pager" aria-label="Route pages">
          <button className="btn sm" onClick={() => setPage(pg - 1)} disabled={pg === 0}>Earlier</button>
          <span className="dim sm">Page {pg + 1} of {pages} · {plural(route.rows.length, route.kind)}</span>
          <button className="btn sm" onClick={() => setPage(pg + 1)} disabled={pg >= pages - 1}>Later</button>
        </nav>
      ) : null}
      <p className="cap">
        {route.kind === 'bio' ? 'A row ticks itself when your journal shows that species analysed on that body, even before the import.'
          : route.kind === 'body' ? 'A row ticks itself when your journal shows that body scanned, even before the import.'
          : 'A row ticks itself when you arrive in that system after the import.'}{' '}
        Tick or untick a row by hand and the journal leaves it alone. Imported {dateTime(route.importedAt)}.
      </p>
    </>
  )
}
