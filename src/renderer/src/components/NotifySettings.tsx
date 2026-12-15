import { useEffect, useRef, useState } from 'react'
import { ALERT_KINDS, type AlertPrefs } from '@shared/notify'
import { Panel } from './ui'

/** Footer popup: which Windows notifications to show, and a test one. */
export function NotifySettings({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [prefs, setPrefs] = useState<AlertPrefs>()
  const [test, setTest] = useState<'sent' | 'failed'>()
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
    void window.ed.notify.get().then(setPrefs)
  }, [])
  const toggle = (k: keyof AlertPrefs, on: boolean) => {
    if (!prefs) return
    const next = { ...prefs, [k]: on }
    setPrefs(next)
    void window.ed.notify.set(next).then(setPrefs)
  }
  return (
    <dialog ref={ref} className="qdialog nset" closedby="any" aria-label="Notifications" onClose={onClose}>
      <Panel title="Notifications" aside={<button className="btn sm" onClick={() => ref.current?.close()}>Close</button>}>
        <p className="dim sm">Windows notifications while you play. Click one to open its tab here.</p>
        {prefs ? (
          <ul className="nset-list">
            {ALERT_KINDS.map(([k, label, when]) => (
              <li key={k}>
                <label className="check">
                  <input type="checkbox" checked={prefs[k]} onChange={(e) => toggle(k, e.target.checked)} /> <b>{label}</b>
                </label>
                <span className="dim sm">{when}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <p className="dim sm">
          They only show while the game is running. If none appear, check that Windows allows notifications from ED Commander, and that
          Do not disturb isn't on: Windows can turn it on by itself while you play a game.
        </p>
        <div className="qfoot">
          <span className="dim sm" aria-live="polite">
            {test === 'sent' ? 'Sent. It should show in the corner of the screen.' : test === 'failed' ? "Windows can't show notifications here." : ''}
          </span>
          <button className="btn" onClick={() => void window.ed.notify.test().then((ok) => setTest(ok ? 'sent' : 'failed'))}>Send a test</button>
        </div>
      </Panel>
    </dialog>
  )
}
