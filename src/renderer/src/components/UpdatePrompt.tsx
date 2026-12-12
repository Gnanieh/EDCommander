import { useEffect, useRef, useState } from 'react'
import type { UpdateState } from '@shared/types'
import { Bar, Panel } from './ui'
import { ReleaseNotes } from './UpdateNotes'

/** A newer version was found: it's downloading, ready to install, or (portable) on the release page. */
const isFound = (up?: UpdateState): up is UpdateState & { version: string } =>
  !!up?.version && (up.status === 'downloading' || up.status === 'ready' || (up.status === 'available' && !!up.manualUrl))

/** Found and nothing left to wait for: the player can install it or fetch it now. */
const canAct = (up?: UpdateState) => isFound(up) && up.status !== 'downloading'

/**
 * When the update popup opens. By itself once per version, when the update can be installed
 * (or fetched, for the portable build), unless the player chose Later on that version. The footer's
 * Check for updates opens it as soon as a check finds one, Later or not.
 */
export function useUpdatePrompt(up?: UpdateState) {
  const [open, setOpen] = useState(false)
  const [checking, setChecking] = useState(false)
  const [result, setResult] = useState<'none' | 'error'>()
  // Closed this session: "9.9.9 ready". Hiding a download doesn't stop the popup saying it's ready.
  const closed = useRef<string>(undefined)
  const key = isFound(up) ? `${up.version} ${up.status}` : undefined

  useEffect(() => {
    if (canAct(up) && up?.version !== up?.skipped && closed.current !== key) setOpen(true)
  }, [key, up?.skipped])

  useEffect(() => {
    if (!result) return
    const t = setTimeout(() => setResult(undefined), 6000)
    return () => clearTimeout(t)
  }, [result])

  const check = async () => {
    if (isFound(up)) return setOpen(true)
    setChecking(true)
    setResult(undefined)
    const st = await window.ed.update.check().catch((): UpdateState | undefined => undefined)
    setChecking(false)
    if (isFound(st)) setOpen(true)
    else setResult(st?.status === 'none' ? 'none' : 'error')
  }

  const close = () => {
    closed.current = key
    setOpen(false)
    // Later on an update that's ready: don't open by itself for this version again, even after a restart.
    if (canAct(up) && up?.version && up.version !== up.skipped) void window.ed.update.skip(up.version)
  }

  return { open: open && isFound(up), checking, result, check, close }
}

/** Footer button. Hidden in a dev build and while the footer already shows a found update. */
export function UpdateCheckButton({ up, checking, result, onCheck }: { up?: UpdateState; checking: boolean; result?: 'none' | 'error'; onCheck: () => void }) {
  if (!up || up.status === 'disabled' || isFound(up)) return null
  const busy = checking || up.status === 'checking'
  const label = busy ? 'Checking…' : result === 'none' ? 'Up to date' : result === 'error' ? "Couldn't check" : 'Check for updates'
  const title =
    result === 'none'
      ? `v${up.current} is the newest version`
      : result === 'error'
        ? 'GitHub could not be reached. Check your connection and try again.'
        : 'Looks for a newer version on GitHub'
  return (
    <button className={`btn sm${result === 'none' ? ' ok' : ''}`} onClick={onCheck} disabled={busy} title={title} aria-live="polite">
      {label}
    </button>
  )
}

/** The popup: what's new, and how to get it. */
export function UpdatePopup({ up, onClose }: { up: UpdateState & { version: string }; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
  }, [])
  const close = () => ref.current?.close()
  const title = up.status === 'ready' ? 'Update ready' : 'Update available'
  const notes = up.notes ?? []
  return (
    <dialog ref={ref} className="qdialog notes upop" closedby="any" aria-label={title} onClose={onClose}>
      <Panel title={title} aside={<button className="btn sm" onClick={close}>Close</button>}>
        <p className="upop-lead">
          <b>v{up.version}</b> is out. You have v{up.current}.
        </p>
        {up.status === 'downloading' ? (
          <div className="upop-dl">
            <Bar value={up.percent ?? 0} tone="orange" label="Download progress" />
            <p className="dim sm">Downloading… {up.percent ?? 0}%. You can close this: it carries on, and this window tells you when it's ready.</p>
          </div>
        ) : up.status === 'ready' ? (
          <p className="dim sm">Downloaded. Restarting installs it and opens the app again in a few seconds. If you'd rather wait, it installs when you next close the app.</p>
        ) : (
          <p className="dim sm">The portable version can't update itself. Download the new one from the release page and use it in place of this one.</p>
        )}
        {notes.length ? (
          <>
            <h3 className="upop-h">What's new</h3>
            {notes.map((r) => <ReleaseNotes key={r.version} r={r} current={up.current} />)}
          </>
        ) : null}
        <div className="qfoot">
          <span className="dim sm">
            {up.status === 'downloading' ? null : 'Later keeps this from opening again for this version. The footer still shows it.'}
          </span>
          <span className="wp-acts">
            {up.status === 'downloading' ? (
              <button className="btn" onClick={close}>Hide</button>
            ) : (
              <>
                <button className="btn" onClick={close}>Later</button>
                {up.status === 'ready' ? (
                  <button className="btn primary" onClick={() => void window.ed.update.install()}>Restart now</button>
                ) : (
                  <a className="btn primary" href={up.manualUrl} target="_blank" rel="noreferrer" onClick={close} title="Opens the release page in your browser">
                    Open release page
                  </a>
                )}
              </>
            )}
          </span>
        </div>
      </Panel>
    </dialog>
  )
}
