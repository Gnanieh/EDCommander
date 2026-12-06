import type { OverlayState, Snapshot, UpdateState } from '../shared/types'
import type { Quest } from '../shared/quests'

declare global {
  interface Window {
    ed: {
      getState(): Promise<Snapshot | undefined>
      onState(cb: (s: Snapshot) => void): () => void
      chooseFolder(): Promise<boolean>
      openFolder(): Promise<string>
      update: {
        get(): Promise<UpdateState>
        on(cb: (s: UpdateState) => void): () => void
        install(): Promise<void>
      }
      quests: {
        get(): Promise<Quest[]>
        save(list: Quest[]): Promise<Quest[]>
        on(cb: (list: Quest[]) => void): () => void
      }
      overlay: {
        get(): Promise<OverlayState>
        on(cb: (s: OverlayState) => void): () => void
        show(show: boolean): Promise<void>
        edit(on: boolean): Promise<void>
        opacity(o: number): Promise<void>
        size(w: number, h: number): Promise<void>
      }
    }
  }
}

export {}
