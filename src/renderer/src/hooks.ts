import { useEffect, useState } from 'react'
import type { OverlayState, UpdateState } from '@shared/types'
import type { Route } from '@shared/route'

/** Re-render every few seconds so "x min ago" labels stay true. */
export function useNow(ms = 10_000): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}

export const keyLabel = (k?: string): string => (k ? k.replace('CommandOrControl', 'Ctrl').replace(/\+/g, ' + ') : 'not available')

/** Overlay window state from the main process (also used by the main window's controls). */
export function useOverlayState(): OverlayState | undefined {
  const [st, setSt] = useState<OverlayState>()
  useEffect(() => {
    let alive = true
    void window.ed.overlay.get().then((s) => alive && setSt(s))
    const off = window.ed.overlay.on(setSt)
    return () => {
      alive = false
      off()
    }
  }, [])
  return st
}

/** The imported Spansh route; the main process pushes it again whenever a row ticks. */
export function useRoute(): Route | undefined {
  const [r, setR] = useState<Route>()
  useEffect(() => {
    let alive = true
    void window.ed.route.get().then((x) => alive && setR(x))
    const off = window.ed.route.on(setR)
    return () => {
      alive = false
      off()
    }
  }, [])
  return r
}

/** Self-update state from the main process. */
export function useUpdateState(): UpdateState | undefined {
  const [st, setSt] = useState<UpdateState>()
  useEffect(() => {
    let alive = true
    void window.ed.update.get().then((s) => alive && setSt(s))
    const off = window.ed.update.on(setSt)
    return () => {
      alive = false
      off()
    }
  }, [])
  return st
}
