import { useEffect, useRef, useState } from 'react'
import { BLOCK_IDS, BLOCKS, PRESETS, presetOf, type BlockId } from '@shared/overlay'
import { Panel } from './ui'

type Row = { id: BlockId; on: boolean }

/** Shown blocks in their order, then the hidden ones, so each keeps its place while you switch it off and on. */
const toRows = (shown: readonly BlockId[]): Row[] => [
  ...shown.map((id) => ({ id, on: true })),
  ...BLOCK_IDS.filter((id) => !shown.includes(id)).map((id) => ({ id, on: false }))
]

/** Which blocks the overlay shows, and in what order. Each change goes to the overlay at once. */
export function OverlayLayout({ blocks, onClose }: { blocks: readonly BlockId[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  // Same as the quest popup: the browser handles Esc, the backdrop click, focus and stacking.
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
  }, [])
  const [rows, setRows] = useState(() => toRows(blocks))
  // Moving a row moves its element, which drops the focus: give it back to the button pressed.
  const pressed = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    const b = pressed.current
    pressed.current = null
    if (b?.disabled) b.parentElement?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    else b?.focus()
  }, [rows])

  const shown = rows.filter((r) => r.on).map((r) => r.id)
  const save = (next: Row[]) => {
    setRows(next)
    void window.ed.overlay.layout(next.filter((r) => r.on).map((r) => r.id))
  }
  const move = (i: number, by: -1 | 1, b: HTMLButtonElement) => {
    const next = [...rows]
    ;[next[i], next[i + by]] = [next[i + by], next[i]]
    pressed.current = b
    save(next)
  }
  const preset = presetOf(shown)

  return (
    <dialog ref={ref} className="qdialog olay" closedby="any" aria-label="Overlay layout" onClose={onClose}>
      <Panel
        title={`${preset ?? 'Custom'} layout: ${shown.length} of ${BLOCK_IDS.length} blocks shown`}
        aside={<button className="btn sm" onClick={() => ref.current?.close()}>Close</button>}
      >
        <p className="sm dim">Changes show on the overlay at once. The system name always stays at the top. A block with nothing to show stays hidden.</p>
        <div className="etypes" role="group" aria-label="Presets">
          {PRESETS.map((p) => (
            <button key={p.name} className="etype" aria-pressed={p.name === preset} onClick={() => save(toRows(p.blocks))}>{p.name}</button>
          ))}
        </div>
        <ol className="olay-list">
          {rows.map((r, i) => (
            <li key={r.id} className={r.on ? '' : 'off'}>
              <label className="qcheck">
                <input type="checkbox" checked={r.on} onChange={() => save(rows.map((x) => (x.id === r.id ? { ...x, on: !x.on } : x)))} />
                {BLOCKS[r.id]}
              </label>
              <button className="btn sm" disabled={i === 0} aria-label={`Move ${BLOCKS[r.id]} up`} onClick={(e) => move(i, -1, e.currentTarget)}>Up</button>
              <button className="btn sm" disabled={i === rows.length - 1} aria-label={`Move ${BLOCKS[r.id]} down`} onClick={(e) => move(i, 1, e.currentTarget)}>Down</button>
            </li>
          ))}
        </ol>
      </Panel>
    </dialog>
  )
}
