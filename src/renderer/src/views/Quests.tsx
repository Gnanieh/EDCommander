import { useEffect, useMemo, useRef, useState } from 'react'
import type { CommanderState } from '@shared/types'
import { importQuest, inputOptions, missingInput, needsMet, questPrompt, QUEST_TEMPLATES, stepDone, templateValues, trackName, trackProgress, type Quest, type QuestStep } from '@shared/quests'
import { Bar, Empty, Panel } from '../components/ui'
import { dateTime } from '../format'

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

export default function Quests({ s }: { s: CommanderState }) {
  const [list, setList] = useState<Quest[]>()
  const [building, setBuilding] = useState(false)
  const [notice, setNotice] = useState<string[]>([])

  useEffect(() => {
    let alive = true
    void window.ed.quests.get().then((q) => alive && setList(q))
    const off = window.ed.quests.on(setList)
    return () => {
      alive = false
      off()
    }
  }, [])

  const save = (next: Quest[]) => {
    setList(next)
    void window.ed.quests.save(next)
  }

  if (!list) return <p className="dim">Loading quests…</p>

  const open = list.filter((q) => q.steps.some((st) => !stepDone(st, s)))
  const lead = open[0]
  const leadDone = lead ? lead.steps.filter((st) => stepDone(st, s)).length : 0
  const heading = !list.length
    ? 'Plan a goal with an AI assistant and track it here'
    : lead
      ? `${lead.title}: ${leadDone} of ${plural(lead.steps.length, 'step')} done`
      : `All ${plural(list.length, 'quest')} complete`

  return (
    <>
      <div className="sh">
        <h2 className="title nomb">{heading}</h2>
        {!building && list.length ? <button className="btn primary" onClick={() => setBuilding(true)}>New quest</button> : null}
      </div>

      {building || !list.length ? (
        <Builder
          s={s}
          onCancel={list.length ? () => setBuilding(false) : undefined}
          onImport={(q, warnings) => {
            save([q, ...list])
            setNotice(warnings)
            setBuilding(false)
          }}
        />
      ) : null}

      {notice.length ? (
        <div className="panel qnotice" role="status">
          <p><b>Imported.</b> {plural(notice.length, 'step')} couldn't be matched to your journal data and will be ticked by hand:</p>
          <ul>{notice.map((w) => <li key={w}>{w}</li>)}</ul>
          <button className="btn sm" onClick={() => setNotice([])}>OK</button>
        </div>
      ) : null}

      {list.length ? (
        <QuestBoard
          list={list}
          s={s}
          onChange={(next) => save(list.map((x) => (x.id === next.id ? next : x)))}
          onDelete={(id) => save(list.filter((x) => x.id !== id))}
        />
      ) : null}
    </>
  )
}

const PAGE = 6
type Tab = 'active' | 'done' | 'all'
type Sort = 'new' | 'most' | 'least'
const TABS: [Tab, string][] = [['active', 'Active'], ['done', 'Completed'], ['all', 'All']]

function QuestBoard({ list, s, onChange, onDelete }: { list: Quest[]; s: CommanderState; onChange: (q: Quest) => void; onDelete: (id: string) => void }) {
  const [tab, setTab] = useState<Tab>('active')
  const [tpl, setTpl] = useState('')
  const [sort, setSort] = useState<Sort>('new')
  const [page, setPage] = useState(0)
  const [sel, setSel] = useState<string>()

  const rows = list.map((q) => {
    const done = q.steps.map((st) => stepDone(st, s))
    const count = done.filter(Boolean).length
    const next = done.indexOf(false)
    return { q, count, next, complete: next < 0, share: count / q.steps.length }
  })
  const byTab: Record<Tab, typeof rows> = { active: rows.filter((r) => !r.complete), done: rows.filter((r) => r.complete), all: rows }
  // Only templates the player actually has quests for.
  const usedTemplates = QUEST_TEMPLATES.filter((t) => list.some((q) => q.template === t.id))
  const filtered = byTab[tab].filter((r) => !tpl || r.q.template === tpl)
  const sorted = [...filtered].sort((a, b) =>
    sort === 'most' ? b.share - a.share : sort === 'least' ? a.share - b.share : b.q.createdAt.localeCompare(a.q.createdAt)
  )
  const pages = Math.max(1, Math.ceil(sorted.length / PAGE))
  const pg = Math.min(page, pages - 1)
  const visible = sorted.slice(pg * PAGE, pg * PAGE + PAGE)
  // Looked up in the whole list, so the popup stays open when a tick moves the quest to another tab.
  const picked = list.find((q) => q.id === sel)

  const reset = () => setPage(0)

  return (
    <>
      <div className="qbar">
        <div className="qtabs" role="tablist" aria-label="Quest status">
          {TABS.map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => { setTab(id); reset() }}>
              {label} <span className="dim sm">{byTab[id].length}</span>
            </button>
          ))}
        </div>
        <div className="qfilters">
          {usedTemplates.length > 1 ? (
            <label>
              Template
              <select value={tpl} onChange={(e) => { setTpl(e.target.value); reset() }}>
                <option value="">All templates</option>
                {usedTemplates.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
              </select>
            </label>
          ) : null}
          <label>
            Sort
            <select value={sort} onChange={(e) => { setSort(e.target.value as Sort); reset() }}>
              <option value="new">Newest first</option>
              <option value="most">Most progress</option>
              <option value="least">Least progress</option>
            </select>
          </label>
        </div>
      </div>

      {sorted.length ? (
        <section className="panel">
          <div className="scroll">
            <table className="quests">
              <thead><tr><th>Quest</th><th className="qprog">Progress</th><th>Next step</th><th className="r">Added</th></tr></thead>
              <tbody>
                {visible.map((r) => (
                  <tr key={r.q.id} onClick={() => setSel(r.q.id)}>
                    <td>
                      <button className="qrow" aria-haspopup="dialog" onClick={(e) => { e.stopPropagation(); setSel(r.q.id) }}>{r.q.title}</button>
                      <div className="dim sm">{QUEST_TEMPLATES.find((t) => t.id === r.q.template)?.title ?? 'Personal quest'}</div>
                    </td>
                    <td>
                      <div className="inline-bar">
                        <Bar value={r.share * 100} tone={r.complete ? 'green' : 'orange'} label={`${r.q.title} progress`} />
                        <b className="fig">{r.count} / {r.q.steps.length}</b>
                      </div>
                    </td>
                    <td className="sm">{r.complete ? <span className="good">Complete</span> : r.q.steps[r.next].title}</td>
                    <td className="r nowrap dim sm">{dateTime(r.q.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pages > 1 ? (
            <nav className="pager" aria-label="Quest pages">
              <button className="btn sm" onClick={() => setPage(pg - 1)} disabled={pg === 0}>Newer</button>
              <span className="dim sm">Page {pg + 1} of {pages} · {plural(sorted.length, 'quest')}</span>
              <button className="btn sm" onClick={() => setPage(pg + 1)} disabled={pg >= pages - 1}>Older</button>
            </nav>
          ) : null}
        </section>
      ) : (
        <Empty>{tpl ? 'No quest in this tab uses that template.' : tab === 'done' ? 'No quest is complete yet.' : 'Every quest is complete.'}</Empty>
      )}
      {picked ? (
        <QuestDialog key={picked.id} q={picked} s={s} onChange={onChange} onDelete={() => onDelete(picked.id)} onClose={() => setSel(undefined)} />
      ) : null}
    </>
  )
}

function Builder({ s, onImport, onCancel }: { s: CommanderState; onImport: (q: Quest, warnings: string[]) => void; onCancel?: () => void }) {
  const [tplId, setTplId] = useState(QUEST_TEMPLATES[0].id)
  const tpl = QUEST_TEMPLATES.find((t) => t.id === tplId)!
  const [raw, setRaw] = useState<Record<string, string>>({})
  const [reply, setReply] = useState('')
  const [error, setError] = useState<string>()
  const [copied, setCopied] = useState(false)
  const promptRef = useRef<HTMLTextAreaElement>(null)

  // Lists default to their first entry; free text starts empty.
  const values = templateValues(tpl, raw, s)
  const missing = missingInput(tpl, values)
  const key = JSON.stringify(values)
  // Built once per template and inputs, so the text doesn't shift under the reader as live state updates.
  const prompt = useMemo(() => (missing ? '' : questPrompt(tpl, values, s)), [tpl, key, missing])

  const pick = (id: string) => {
    setTplId(id)
    setRaw({})
    setCopied(false)
  }
  const set = (id: string, v: string) => {
    setRaw((r) => ({ ...r, [id]: v }))
    setCopied(false)
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt)
    } catch {
      promptRef.current?.select()
      document.execCommand('copy')
    }
    setCopied(true)
  }

  const doImport = () => {
    const r = importQuest(reply, tpl.id, new Date().toISOString(), `q-${Date.now().toString(36)}`)
    if (r.quest) onImport(r.quest, r.warnings)
    else setError(r.error)
  }

  return (
    <Panel className="qb mb" title="New personal quest" aside={onCancel ? <button className="btn sm" onClick={onCancel}>Cancel</button> : null}>
      <ol className="qb-steps">
        <li>
          <h4>Pick a template</h4>
          <div className="qt-grid" role="radiogroup" aria-label="Quest template">
            {QUEST_TEMPLATES.map((t) => (
              <button key={t.id} role="radio" aria-checked={t.id === tplId} className={`qt${t.id === tplId ? ' on' : ''}`} onClick={() => pick(t.id)}>
                <b>{t.title}</b>
                <span>{t.blurb}</span>
              </button>
            ))}
          </div>
          {tpl.inputs?.length ? (
            <div className="qfields">
              {tpl.inputs.map((i) => {
                const opts = inputOptions(i, s)
                return (
                  <label key={i.id} className="qfield">
                    <span>{i.label}{i.required ? null : <span className="dim"> (optional)</span>}</span>
                    {opts ? (
                      opts.length ? (
                        <select value={values[i.id]} onChange={(e) => set(i.id, e.target.value)}>
                          {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                      ) : <span className="dim sm">Nothing to choose from yet.</span>
                    ) : (
                      <input type="text" value={raw[i.id] ?? ''} onChange={(e) => set(i.id, e.target.value)} placeholder={i.placeholder} maxLength={300} />
                    )}
                  </label>
                )
              })}
            </div>
          ) : null}
        </li>
        <li>
          <h4>Copy the prompt into an AI assistant</h4>
          <p className="dim sm">
            Paste it into Claude, ChatGPT or any assistant. It includes your ranks, ships, engineering, engineers and materials from your journals, but not your commander name.
          </p>
          {missing ? (
            <Empty>Fill in “{missing.label}” above first.</Empty>
          ) : (
            <>
              <textarea ref={promptRef} className="qprompt" readOnly value={prompt} rows={8} aria-label="Prompt to copy" />
              <button key={copied ? 'done' : 'copy'} className={`btn${copied ? ' did' : ''}`} onClick={() => void copy()}>{copied ? 'Copied' : 'Copy prompt'}</button>
            </>
          )}
        </li>
        <li>
          <h4>Paste the whole reply here</h4>
          <textarea
            className="qreply"
            value={reply}
            onChange={(e) => { setReply(e.target.value); setError(undefined) }}
            rows={6}
            placeholder="Paste the assistant's full answer, including the ```json block at the end."
            aria-label="Assistant reply"
          />
          {error ? <p className="bad sm" role="alert">{error}</p> : null}
          <button className="btn primary" disabled={!reply.trim()} onClick={doImport}>Import quest</button>
        </li>
      </ol>
    </Panel>
  )
}

function QuestDialog({ q, s, onChange, onDelete, onClose }: { q: Quest; s: CommanderState; onChange: (q: Quest) => void; onDelete: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  // Modal: the browser handles Esc, the backdrop click (closedby="any"), focus and stacking.
  // No close on unmount: removing an open dialog takes it out of the top layer, and StrictMode would fire onClose.
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
  }, [])
  const [confirm, setConfirm] = useState(false)
  const done = q.steps.map((st) => stepDone(st, s))
  const count = done.filter(Boolean).length
  // One pulse on the step count when it changes (a tick, or the journal completing a step), not on open.
  const [pulse, setPulse] = useState(0)
  const seen = useRef(count)
  useEffect(() => {
    if (seen.current !== count) setPulse((p) => p + 1)
    seen.current = count
  }, [count])
  const next = done.indexOf(false)
  const tpl = QUEST_TEMPLATES.find((t) => t.id === q.template)

  const toggle = (st: QuestStep) => onChange({ ...q, steps: q.steps.map((x) => (x.id === st.id ? { ...x, done: !x.done || undefined } : x)) })

  return (
    <dialog ref={ref} className="qdialog" closedby="any" aria-label={q.title} onClose={onClose}>
      <Panel
        className={`qcard${next < 0 ? ' complete' : ''}`}
        title={q.title}
        aside={
          <span className="qaside">
            <span key={pulse} className={`tag${next < 0 ? '' : ' quiet'}${pulse ? ' did' : ''}`}>{next < 0 ? 'Complete' : `${count} / ${q.steps.length}`}</span>
            <button className="btn sm" onClick={() => ref.current?.close()}>Close</button>
          </span>
        }
      >
        {q.summary ? <p className="qsum">{q.summary}</p> : null}
        <Bar value={(count / q.steps.length) * 100} tone={next < 0 ? 'green' : 'orange'} label={`${q.title} progress`} />
        <ol className="qsteps">
          {q.steps.map((st, i) => {
            const auto = needsMet(st, s)
            return (
              <li key={st.id} className={`${done[i] ? 'done' : ''}${i === next ? ' next' : ''}`}>
                <label className="qcheck">
                  <input type="checkbox" checked={done[i]} disabled={auto} onChange={() => toggle(st)} title={auto ? 'Ticked from your journals' : undefined} />
                  <span className="qt-t">{st.title}</span>
                  {i === next ? <span className="chip warn tiny">Next</span> : null}
                  {st.needs ? <span className="chip info tiny" title="Updates from your journals">Auto</span> : null}
                </label>
                {st.where ? <div className="dim sm qwhere">{st.where}</div> : null}
                {st.detail ? <p className="qdetail">{st.detail}</p> : null}
                {st.needs?.map((t, j) => {
                  const tp = trackProgress(t, s)
                  const name = trackName(t)
                  return (
                    <div key={j} className="qtrack">
                      <span className="sm dim">{name}</span>
                      <span className="sm nowrap">{tp.label}</span>
                      <Bar value={(tp.have / tp.need) * 100} tone={tp.done ? 'green' : 'blue'} label={`${name} progress`} />
                    </div>
                  )
                })}
              </li>
            )
          })}
        </ol>
        <div className="qfoot">
          <span className="dim sm">{tpl?.title ?? 'Personal quest'} · added {dateTime(q.createdAt)}</span>
          {confirm ? (
            <span className="qdel">
              <span className="sm">Delete this quest?</span>
              <button className="btn sm" onClick={onDelete}>Delete</button>
              <button className="btn sm" onClick={() => setConfirm(false)}>Keep</button>
            </span>
          ) : (
            <button className="btn sm" onClick={() => setConfirm(true)}>Delete</button>
          )}
        </div>
      </Panel>
    </dialog>
  )
}
