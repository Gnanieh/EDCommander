import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { Snapshot } from '../shared/types'

const api = {
  getState: (): Promise<Snapshot | undefined> => ipcRenderer.invoke('state:get'),
  onState: (cb: (s: Snapshot) => void): (() => void) => {
    const listener = (_e: IpcRendererEvent, snap: Snapshot) => cb(snap)
    ipcRenderer.on('state:push', listener)
    return () => ipcRenderer.removeListener('state:push', listener)
  },
  chooseFolder: (): Promise<boolean> => ipcRenderer.invoke('folder:choose'),
  openFolder: (): Promise<string> => ipcRenderer.invoke('folder:open')
}

export type EdApi = typeof api

contextBridge.exposeInMainWorld('ed', api)
