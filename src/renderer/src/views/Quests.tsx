import { useEffect, useMemo, useRef, useState } from 'react'
import type { CommanderState } from '@shared/types'
import { importQuest, inputOptions, missingInput, questPrompt, QUEST_TEMPLATES, stepDone, templateValues, trackProgress, type Quest, type QuestStep } from '@shared/quests'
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
    return () => {
      alive = false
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

      <div className="qlist">
        {list.map((q) => (
          <QuestCard
            key={q.id}
            q={q}
            s={s}
            onChange={(next) => save(list.map((x) => (x.id === q.id ? next : x)))}
            onDelete={() => save(list.filter((x) => x.id !== q.id))}
          />
        ))}
      </div>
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
              <button className="btn" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy prompt'}</button>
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

function QuestCard({ q, s, onChange, onDelete }: { q: Quest; s: CommanderState; onChange: (q: Quest) => void; onDelete: () => void }) {
  const [confirm, setConfirm] = useState(false)
  const done = q.steps.map((st) => stepDone(st, s))
  const count = done.filter(Boolean).length
  const next = done.indexOf(false)
  const tpl = QUEST_TEMPLATES.find((t) => t.id === q.template)

  const toggle = (st: QuestStep) => onChange({ ...q, steps: q.steps.map((x) => (x.id === st.id ? { ...x, done: !x.done || undefined } : x)) })

  return (
    <Panel
      className={`qcard${next < 0 ? ' complete' : ''}`}
      title={q.title}
      aside={<span className={`tag${next < 0 ? '' : ' quiet'}`}>{next < 0 ? 'Complete' : `${count} / ${q.steps.length}`}</span>}
    >
      {q.summary ? <p className="qsum">{q.summary}</p> : null}
      <Bar value={(count / q.steps.length) * 100} tone={next < 0 ? 'green' : 'orange'} label={`${q.title} progress`} />
      <ol className="qsteps">
        {q.steps.map((st, i) => {
          const tp = st.track ? trackProgress(st.track, s) : undefined
          const auto = !!tp?.done
          return (
            <li key={st.id} className={`${done[i] ? 'done' : ''}${i === next ? ' next' : ''}`}>
              <label className="qcheck">
                <input type="checkbox" checked={done[i]} disabled={auto} onChange={() => toggle(st)} title={auto ? 'Ticked from your journals' : undefined} />
                <span className="qt-t">{st.title}</span>
                {i === next ? <span className="chip warn tiny">Next</span> : null}
              </label>
              {st.where ? <div className="dim sm qwhere">{st.where}</div> : null}
              {st.detail ? <p className="qdetail">{st.detail}</p> : null}
              {tp ? (
                <div className="qtrack">
                  <Bar value={(tp.have / tp.need) * 100} tone={tp.done ? 'green' : 'blue'} label={`${st.title} progress`} />
                  <span className="sm">{tp.label}</span>
                  <span className="chip info tiny" title="Updates from your journals">Auto</span>
                </div>
              ) : null}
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
  )
}
