import { Fragment, useEffect, useRef, type ReactNode } from 'react'
import readme from '../../../../README.md?raw'
import { notesSince, parseChangelog, type Release } from '@shared/changelog'
import { Panel } from './ui'

// The README's changelog, bundled at build time: the release script dates the notes before it builds.
const RELEASES = parseChangelog(readme)

/** The changelog's own markup: `code` and **bold**. Links show as their text. */
function inline(text: string): ReactNode {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]*\))/g).map((part, i) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 1) return <code key={i}>{part.slice(1, -1)}</code>
    if (part.startsWith('**') && part.endsWith('**') && part.length > 3) return <b key={i}>{part.slice(2, -2)}</b>
    const link = part.match(/^\[([^\]]+)\]\([^)]*\)$/)
    if (link) return <Fragment key={i}>{link[1]}</Fragment>
    return <Fragment key={i}>{part}</Fragment>
  })
}

const day = (d?: string) =>
  d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : undefined

export function ReleaseNotes({ r, current }: { r: Release; current: string }) {
  const label = r.version === 'Unreleased' ? 'Not released yet' : `v${r.version}`
  return (
    <section className="rn">
      <h4>
        {label}
        {r.version === current ? <span className="tag">This version</span> : null}
        {day(r.date) ? <span className="dim sm">{day(r.date)}</span> : null}
      </h4>
      <ul>{r.items.map((it, i) => <li key={i}>{inline(it)}</li>)}</ul>
    </section>
  )
}

/**
 * Update notes in a modal. After an update it lists the versions since the one you had;
 * from the footer button it lists them all.
 */
export function UpdateNotes({ mode, current, updatedFrom, onClose }: { mode: 'update' | 'all'; current: string; updatedFrom?: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  // Same as the quest popup: the browser handles Esc, the backdrop click, focus and stacking.
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
  }, [])
  const fresh = notesSince(RELEASES, current, updatedFrom)
  // A build between releases has no notes for its own version yet: show the newest there are.
  const list = mode === 'all' ? RELEASES : fresh.length ? fresh : RELEASES.slice(0, 1)
  const title = mode === 'update' ? `Updated to v${current}` : 'Update notes'
  return (
    <dialog ref={ref} className="qdialog notes" closedby="any" aria-label={title} onClose={onClose}>
      <Panel title={title} aside={<button className="btn sm" onClick={() => ref.current?.close()}>Close</button>}>
        {mode === 'update' && updatedFrom && fresh.length > 1 ? <p className="dim sm">Everything since v{updatedFrom}, newest first.</p> : null}
        {list.length ? list.map((r) => <ReleaseNotes key={r.version} r={r} current={current} />) : <p className="empty">No notes in this build.</p>}
        {mode === 'update' ? (
          <div className="qfoot">
            <span className="dim sm">You can read these again from Update notes at the bottom of the window.</span>
            <button className="btn primary" onClick={() => ref.current?.close()}>Got it</button>
          </div>
        ) : null}
      </Panel>
    </dialog>
  )
}
