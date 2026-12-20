import { useEffect, useState, type RefObject } from 'react'
import type { OverlayState, Snapshot, UpdateState } from '@shared/types'
import type { Route } from '@shared/route'
import type { Waypoints } from '@shared/waypoints'

/** An element's inner size in pixels, kept up to date as it resizes. 0 until the first measure. */
export function useSize(ref: RefObject<HTMLDivElement | null>) {
  const [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return size
}

/**
 * The journal state from the main process. A whole snapshot arrives when anything changes;
 * when only your position moved (Status.json), just the live status does, merged in here.
 */
export function useSnapshot(): Snapshot | undefined {
  const [snap, setSnap] = useState<Snapshot>()
  useEffect(() => {
    let alive = true
    void window.ed.getState().then((s) => alive && s && setSnap(s))
    const off = window.ed.onState(setSnap)
    const offStatus = window.ed.onStatus((status) => setSnap((p) => (p ? { ...p, state: { ...p.state, status } } : p)))
    return () => {
      alive = false
      off()
      offStatus()
    }
  }, [])
  return snap
}

/** Surface waypoints; the main process pushes them again after a change (or the mark-here shortcut). */
export function useWaypoints(): Waypoints {
  const [w, setW] = useState<Waypoints>({ list: [] })
  useEffect(() => {
    let alive = true
    void window.ed.waypoints.get().then((x) => alive && setW(x))
    const off = window.ed.waypoints.on(setW)
    return () => {
      alive = false
      off()
    }
  }, [])
  return w
}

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
