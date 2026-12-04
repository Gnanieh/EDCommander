// Self-update from GitHub Releases (build.publish in package.json). The installed (NSIS) build
// downloads in the background and installs on restart or quit; the portable build can't replace
// itself, so it only says a new version exists and links to the release page.
import { app } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { UpdateState } from '../shared/types'

const RELEASES = 'https://github.com/Gnanieh/EDCommander/releases/latest'
const EVERY = 6 * 3600_000

let state: UpdateState = { status: 'disabled', current: app.getVersion() }
let push: (s: UpdateState) => void = () => {}

const set = (s: Partial<UpdateState>) => {
  state = { ...state, ...s }
  push(state)
}

export const updateState = (): UpdateState => state

export function startUpdater(enabled: boolean, onChange: (s: UpdateState) => void): void {
  push = onChange
  if (!app.isPackaged || !enabled) return
  const portable = !!process.env.PORTABLE_EXECUTABLE_DIR
  autoUpdater.autoDownload = !portable
  autoUpdater.autoInstallOnAppQuit = !portable
  autoUpdater.logger = null
  autoUpdater.on('checking-for-update', () => set({ status: 'checking' }))
  autoUpdater.on('update-not-available', () => set({ status: 'none', version: undefined, percent: undefined }))
  autoUpdater.on('update-available', (info) =>
    set(portable ? { status: 'available', version: info.version, manualUrl: RELEASES } : { status: 'downloading', version: info.version, percent: 0 }))
  autoUpdater.on('download-progress', (p) => set({ status: 'downloading', percent: Math.round(p.percent) }))
  autoUpdater.on('update-downloaded', (info) => set({ status: 'ready', version: info.version, percent: 100 }))
  // Offline, rate-limited, or no public releases yet: not worth bothering the player about.
  autoUpdater.on('error', () => set({ status: state.status === 'ready' ? 'ready' : 'error' }))
  set({ status: 'idle' })
  const check = () => void autoUpdater.checkForUpdates().catch(() => set({ status: 'error' }))
  check()
  setInterval(check, EVERY).unref()
}

/** Restarts into the downloaded version: a silent install, then the app runs again. */
export function installUpdate(): void {
  if (state.status === 'ready') autoUpdater.quitAndInstall(true, true)
}
