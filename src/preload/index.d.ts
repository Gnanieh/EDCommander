import type { LiveStatus, OverlayState, Snapshot, UpdateState } from '../shared/types'
import type { Quest } from '../shared/quests'
import type { Route } from '../shared/route'
import type { Pin } from '../shared/engineering'
import type { SavedBuild } from '../shared/builds'
import type { Waypoints } from '../shared/waypoints'
import type { NotesState } from '../shared/changelog'
import type { BlockId } from '../shared/overlay'
import type { AlertPrefs } from '../shared/notify'

declare global {
  interface Window {
    ed: {
      getState(): Promise<Snapshot | undefined>
      onState(cb: (s: Snapshot) => void): () => void
      onStatus(cb: (st: LiveStatus | undefined) => void): () => void
      chooseFolder(): Promise<boolean>
      openFolder(): Promise<string>
      update: {
        get(): Promise<UpdateState>
        on(cb: (s: UpdateState) => void): () => void
        install(): Promise<void>
        check(): Promise<UpdateState>
        skip(version: string): Promise<void>
      }
      quests: {
        get(): Promise<Quest[]>
        save(list: Quest[]): Promise<Quest[]>
        on(cb: (list: Quest[]) => void): () => void
      }
      route: {
        get(): Promise<Route | undefined>
        import(): Promise<{ route?: Route; error?: string; canceled?: boolean }>
        paste(): Promise<{ route?: Route; error?: string }>
        tick(index: number, done: boolean): Promise<Route | undefined>
        on(cb: (r: Route | undefined) => void): () => void
      }
      pins: {
        get(): Promise<Pin[]>
        save(list: Pin[]): Promise<Pin[]>
      }
      builds: {
        get(): Promise<SavedBuild[]>
        save(list: SavedBuild[]): Promise<SavedBuild[]>
      }
      notes: {
        get(): Promise<NotesState>
        seen(): Promise<void>
      }
      waypoints: {
        get(): Promise<Waypoints>
        save(w: Waypoints): Promise<Waypoints>
        on(cb: (w: Waypoints) => void): () => void
      }
      notify: {
        get(): Promise<AlertPrefs | null>
        set(p: AlertPrefs): Promise<AlertPrefs>
        test(): Promise<boolean>
      }
      onNavigate(cb: (hash: string) => void): () => void
      overlay: {
        get(): Promise<OverlayState>
        on(cb: (s: OverlayState) => void): () => void
        show(show: boolean): Promise<void>
        edit(on: boolean): Promise<void>
        opacity(o: number): Promise<void>
        layout(blocks: readonly BlockId[]): Promise<void>
        size(w: number, h: number): Promise<void>
      }
    }
  }
}

export {}
