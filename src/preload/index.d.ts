import type { Snapshot } from '../shared/types'

declare global {
  interface Window {
    ed: {
      getState(): Promise<Snapshot | undefined>
      onState(cb: (s: Snapshot) => void): () => void
      chooseFolder(): Promise<boolean>
      openFolder(): Promise<string>
    }
  }
}

export {}
