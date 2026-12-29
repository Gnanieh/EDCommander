import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { LiveStatus, OverlayState, Snapshot, UpdateState } from '../shared/types'
import type { Quest } from '../shared/quests'
import type { Route } from '../shared/route'
import type { Pin } from '../shared/engineering'
import type { SavedBuild } from '../shared/builds'
import type { Waypoints } from '../shared/waypoints'
import type { NotesState } from '../shared/changelog'
import type { BlockId } from '../shared/overlay'
import type { AlertPrefs } from '../shared/notify'

const api = {
  getState: (): Promise<Snapshot | undefined> => ipcRenderer.invoke('state:get'),
  onState: (cb: (s: Snapshot) => void): (() => void) => {
    const listener = (_e: IpcRendererEvent, snap: Snapshot) => cb(snap)
    ipcRenderer.on('state:push', listener)
    return () => ipcRenderer.removeListener('state:push', listener)
  },
  /** Live status alone, when only your position changed: merge it into the last snapshot. */
  onStatus: (cb: (st: LiveStatus | undefined) => void): (() => void) => {
    const listener = (_e: IpcRendererEvent, st: LiveStatus | undefined) => cb(st)
    ipcRenderer.on('status:push', listener)
    return () => ipcRenderer.removeListener('status:push', listener)
  },
  chooseFolder: (): Promise<boolean> => ipcRenderer.invoke('folder:choose'),
  openFolder: (): Promise<string> => ipcRenderer.invoke('folder:open'),
  update: {
    get: (): Promise<UpdateState> => ipcRenderer.invoke('update:get'),
    on: (cb: (s: UpdateState) => void): (() => void) => {
      const listener = (_e: IpcRendererEvent, st: UpdateState) => cb(st)
      ipcRenderer.on('update:push', listener)
      return () => ipcRenderer.removeListener('update:push', listener)
    },
    install: (): Promise<void> => ipcRenderer.invoke('update:install'),
    /** Checks GitHub now, whatever the automatic check is set to, and resolves with what it found. */
    check: (): Promise<UpdateState> => ipcRenderer.invoke('update:check'),
    /** Later: the popup for this version doesn't open by itself again. */
    skip: (version: string): Promise<void> => ipcRenderer.invoke('update:skip', version)
  },
  quests: {
    get: (): Promise<Quest[]> => ipcRenderer.invoke('quests:get'),
    save: (list: Quest[]): Promise<Quest[]> => ipcRenderer.invoke('quests:save', list),
    /** The main process marked steps done (their needs were met). */
    on: (cb: (list: Quest[]) => void): (() => void) => {
      const listener = (_e: IpcRendererEvent, list: Quest[]) => cb(list)
      ipcRenderer.on('quests:push', listener)
      return () => ipcRenderer.removeListener('quests:push', listener)
    }
  },
  route: {
    get: (): Promise<Route | undefined> => ipcRenderer.invoke('route:get'),
    /** Opens a file picker in the main process; the renderer never sees a path. */
    import: (): Promise<{ route?: Route; error?: string; canceled?: boolean }> => ipcRenderer.invoke('route:import'),
    paste: (): Promise<{ route?: Route; error?: string }> => ipcRenderer.invoke('route:paste'),
    tick: (index: number, done: boolean): Promise<Route | undefined> => ipcRenderer.invoke('route:tick', index, done),
    on: (cb: (r: Route | undefined) => void): (() => void) => {
      const listener = (_e: IpcRendererEvent, r: Route | undefined) => cb(r)
      ipcRenderer.on('route:push', listener)
      return () => ipcRenderer.removeListener('route:push', listener)
    }
  },
  pins: {
    get: (): Promise<Pin[]> => ipcRenderer.invoke('pins:get'),
    save: (list: Pin[]): Promise<Pin[]> => ipcRenderer.invoke('pins:save', list)
  },
  builds: {
    get: (): Promise<SavedBuild[]> => ipcRenderer.invoke('builds:get'),
    save: (list: SavedBuild[]): Promise<SavedBuild[]> => ipcRenderer.invoke('builds:save', list)
  },
  notes: {
    get: (): Promise<NotesState> => ipcRenderer.invoke('notes:get'),
    /** The player closed the update notes: don't show them again for this version. */
    seen: (): Promise<void> => ipcRenderer.invoke('notes:seen')
  },
  waypoints: {
    get: (): Promise<Waypoints> => ipcRenderer.invoke('waypoints:get'),
    save: (w: Waypoints): Promise<Waypoints> => ipcRenderer.invoke('waypoints:save', w),
    on: (cb: (w: Waypoints) => void): (() => void) => {
      const listener = (_e: IpcRendererEvent, w: Waypoints) => cb(w)
      ipcRenderer.on('waypoints:push', listener)
      return () => ipcRenderer.removeListener('waypoints:push', listener)
    }
  },
  notify: {
    /** null in the portable version, which shows none. */
    get: (): Promise<AlertPrefs | null> => ipcRenderer.invoke('notify:get'),
    set: (p: AlertPrefs): Promise<AlertPrefs> => ipcRenderer.invoke('notify:set', p),
    /** Shows a sample notification whatever the settings; false if Windows can't show one. */
    test: (): Promise<boolean> => ipcRenderer.invoke('notify:test')
  },
  /** A click on a notification: the tab (hash) to open. */
  onNavigate: (cb: (hash: string) => void): (() => void) => {
    const listener = (_e: IpcRendererEvent, hash: string) => cb(hash)
    ipcRenderer.on('nav:go', listener)
    return () => ipcRenderer.removeListener('nav:go', listener)
  },
  overlay: {
    get: (): Promise<OverlayState> => ipcRenderer.invoke('overlay:get'),
    on: (cb: (s: OverlayState) => void): (() => void) => {
      const listener = (_e: IpcRendererEvent, st: OverlayState) => cb(st)
      ipcRenderer.on('overlay:push', listener)
      return () => ipcRenderer.removeListener('overlay:push', listener)
    },
    show: (show: boolean): Promise<void> => ipcRenderer.invoke('overlay:show', show),
    edit: (on: boolean): Promise<void> => ipcRenderer.invoke('overlay:edit', on),
    opacity: (o: number): Promise<void> => ipcRenderer.invoke('overlay:opacity', o),
    /** The blocks to show, top to bottom. */
    layout: (blocks: readonly BlockId[]): Promise<void> => ipcRenderer.invoke('overlay:layout', blocks),
    size: (w: number, h: number): Promise<void> => ipcRenderer.invoke('overlay:size', w, h)
  }
}

export type EdApi = typeof api

contextBridge.exposeInMainWorld('ed', api)
