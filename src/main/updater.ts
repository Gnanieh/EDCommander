// Self-update from GitHub Releases (build.publish in package.json). The installed (NSIS) build
// downloads in the background and installs on restart or quit; the portable build can't replace
// itself, so it only says a new version exists and links to the release page.
import { app } from 'electron'
import { autoUpdater, type UpdateInfo } from 'electron-updater'
import { updateNotes } from '../shared/changelog'
import type { UpdateState } from '../shared/types'

const RELEASES = 'https://github.com/Gnanieh/EDCommander/releases/latest'
const EVERY = 6 * 3600_000

let state: UpdateState = { status: 'disabled', current: app.getVersion() }
let push: (s: UpdateState) => void = () => {}
let saveSkipped: (v: string) => void = () => {}
let started = false

const set = (s: Partial<UpdateState>) => {
  state = { ...state, ...s }
  push(state)
}

export const updateState = (): UpdateState => state

const found = (info: UpdateInfo) => ({ version: info.version, notes: updateNotes(info.releaseNotes, info.version) })

let inflight: Promise<void> | undefined
let check = (): Promise<void> =>
  (inflight ??= autoUpdater
    .checkForUpdates()
    .then(() => undefined, () => set({ status: 'error' }))
    .finally(() => (inflight = undefined)))

export interface UpdaterOptions {
  /** false: no check by itself. The player can still check from the footer. */
  auto: boolean
  /** The version the player chose Later on, from settings. */
  skipped?: string
  onChange: (s: UpdateState) => void
  onSkip: (version: string) => void
}

export function startUpdater({ auto, skipped, onChange, onSkip }: UpdaterOptions): void {
  push = onChange
  saveSkipped = onSkip
  state = { ...state, skipped }
  if (!app.isPackaged) return demo(auto)
  started = true
  const portable = !!process.env.PORTABLE_EXECUTABLE_DIR
  autoUpdater.autoDownload = !portable
  autoUpdater.autoInstallOnAppQuit = !portable
  // Notes for every release since this one, not only the newest: a player may skip a few.
  autoUpdater.fullChangelog = true
  autoUpdater.logger = null
  autoUpdater.on('checking-for-update', () => {
    // A recheck while a download waits to install changes nothing the player needs to see.
    if (state.status !== 'ready') set({ status: 'checking' })
  })
  autoUpdater.on('update-not-available', () => set({ status: 'none', version: undefined, percent: undefined, notes: undefined }))
  autoUpdater.on('update-available', (info) => {
    if (state.status === 'ready' && state.version === info.version) return
    set(portable ? { status: 'available', ...found(info), manualUrl: RELEASES } : { status: 'downloading', ...found(info), percent: 0 })
  })
  autoUpdater.on('download-progress', (p) => set({ status: 'downloading', percent: Math.round(p.percent) }))
  autoUpdater.on('update-downloaded', (info) => set({ status: 'ready', ...found(info), percent: 100 }))
  // Offline, rate-limited, or no public releases yet: not worth bothering the player about.
  autoUpdater.on('error', () => set({ status: state.status === 'ready' ? 'ready' : 'error' }))
  set({ status: 'idle' })
  if (!auto) return
  void check()
  setInterval(() => void check(), EVERY).unref()
}

/**
 * The footer's Check for updates: resolves once the check is done, with what it found.
 * A check already running is waited for; a download under way or done needs no check.
 */
export async function checkForUpdate(): Promise<UpdateState> {
  if (started && state.status !== 'downloading' && state.status !== 'ready') await check()
  return state
}

/** Later in the update popup: it won't open again by itself for this version. */
export function skipUpdate(version: unknown): void {
  if (typeof version !== 'string' || version !== state.version) return
  saveSkipped(version)
  set({ skipped: version })
}

/** Restarts into the downloaded version: a silent install, then the app runs again. */
export function installUpdate(): void {
  if (state.status === 'ready') autoUpdater.quitAndInstall(true, true)
}

/**
 * A dev build can't update. ED_UPDATE_DEMO=installed (or portable) fakes a check that finds
 * v9.9.9, and =latest one that finds nothing, so the footer and the popup can be tried without
 * publishing a release.
 */
function demo(auto: boolean): void {
  const mode = process.env.ED_UPDATE_DEMO
  if (mode !== 'installed' && mode !== 'portable' && mode !== 'latest') return
  started = true
  const version = '9.9.9'
  const notes = [{ version, items: ['A made-up release, to try the update popup.', 'Notes keep `code` and **bold**.'] }]
  check = async () => {
    set({ status: 'checking' })
    await new Promise((r) => setTimeout(r, 1500))
    if (mode === 'latest') return set({ status: 'none' })
    if (mode === 'portable') return set({ status: 'available', version, notes, manualUrl: RELEASES })
    let percent = 0
    set({ status: 'downloading', version, notes, percent })
    const timer = setInterval(() => {
      percent = Math.min(100, percent + 20)
      set(percent < 100 ? { percent } : { status: 'ready', percent })
      if (percent >= 100) clearInterval(timer)
    }, 700)
  }
  set({ status: 'idle' })
  if (auto) void check()
}
