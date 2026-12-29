import { app, BrowserWindow, clipboard, dialog, globalShortcut, ipcMain, Notification, screen, session, shell, type IpcMainInvokeEvent } from 'electron'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defaultJournalDir } from './journal/folder'
import { JournalService } from './journal/service'
import type { OverlayState, Snapshot } from '../shared/types'
import { latchQuests, sanitizeQuests, type Quest } from '../shared/quests'
import { parseEdGalaxy, parseSpanshCsv, sanitizeRoute, setRowDone, tickRoute, tickStart, type Route, type RouteCursor, type RouteEvent } from '../shared/route'
import { sanitizePins, type Pin } from '../shared/engineering'
import { sanitizeBuilds, type SavedBuild } from '../shared/builds'
import { sanitizeWaypoints, waypointHere, type Waypoints } from '../shared/waypoints'
import { notesOnStart, type NotesState } from '../shared/changelog'
import { sanitizeLayout, type BlockId } from '../shared/overlay'
import { Alerts, playing, questAlert, sanitizePrefs, type Alert } from '../shared/notify'
import icon from '../../resources/icon.ico?asset'
import { checkForUpdate, installUpdate, skipUpdate, startUpdater, updateState } from './updater'
import { isAppUrl, isExternalAllowed } from './security'

// Must match build.appId so the taskbar groups the window with the installed shortcut.
const APP_ID = 'dev.sigis.edcommander'

interface OverlaySettings { bounds?: Electron.Rectangle; opacity?: number; visible?: boolean; blocks?: BlockId[] }
interface Settings {
  journalDir?: string
  bounds?: Electron.Rectangle
  maximized?: boolean
  overlay?: OverlaySettings
  /** false turns off the automatic update check against GitHub Releases. Check for updates still works. */
  checkForUpdates?: boolean
  /** The newer version the player chose Later on: its popup doesn't open by itself again. */
  skippedUpdate?: string
  /** The version whose update notes the player last closed: newer ones show once at start-up. */
  lastSeenVersion?: string
  /** Windows notifications, by kind (shared/notify.ts). A kind is on unless it is false here. */
  notifications?: Record<string, boolean>
}

// Global, so they work while the game has focus. The first free one in each list wins:
// another app may already hold the plain Ctrl+Shift chord.
const KEYS_TOGGLE = ['CommandOrControl+Shift+O', 'CommandOrControl+Alt+Shift+O']
const KEYS_EDIT = ['CommandOrControl+Shift+M', 'CommandOrControl+Alt+Shift+M']
const KEYS_MARK = ['CommandOrControl+Shift+W', 'CommandOrControl+Alt+Shift+W']
const OVERLAY_SIZE = { width: 340, height: 300 }
const MIN_OPACITY = 0.3

const settingsPath = () => join(app.getPath('userData'), 'settings.json')
// Personal quests are the player's own data, not journal state: kept apart from settings.
const questsPath = () => join(app.getPath('userData'), 'quests.json')

function loadQuests(): Quest[] {
  try {
    return sanitizeQuests(JSON.parse(readFileSync(questsPath(), 'utf8')))
  } catch {
    return []
  }
}

function saveQuests(v: unknown): Quest[] {
  quests = sanitizeQuests(v)
  try {
    writeFileSync(questsPath(), JSON.stringify(quests, null, 2))
  } catch {
    // Not fatal: the quests just won't survive a restart.
  }
  return quests
}

// The imported Spansh route: player data too. Ticks from the journal are saved with it.
const routePath = () => join(app.getPath('userData'), 'route.json')

function loadRouteFile(): Route | undefined {
  try {
    return sanitizeRoute(JSON.parse(readFileSync(routePath(), 'utf8')))
  } catch {
    return undefined
  }
}

function saveRoute(): void {
  try {
    writeFileSync(routePath(), JSON.stringify(route, null, 2))
  } catch {
    // Not fatal: the route just won't survive a restart.
  }
}

function pushRoute(): void {
  for (const w of [win, overlay]) if (w && !w.isDestroyed()) w.webContents.send('route:push', route)
}

// Pinned engineering blueprints (Inventory → Material trader): the player's own data, like quests.
const pinsPath = () => join(app.getPath('userData'), 'pins.json')

function loadPins(): Pin[] {
  try {
    return sanitizePins(JSON.parse(readFileSync(pinsPath(), 'utf8')))
  } catch {
    return []
  }
}

function savePins(v: unknown): Pin[] {
  const pins = sanitizePins(v)
  try {
    writeFileSync(pinsPath(), JSON.stringify(pins, null, 2))
  } catch {
    // Not fatal: the pins just won't survive a restart.
  }
  return pins
}

// Saved ship builds (Ships → Planner): the player's own data, like pins.
const buildsPath = () => join(app.getPath('userData'), 'builds.json')

function loadBuilds(): SavedBuild[] {
  try {
    return sanitizeBuilds(JSON.parse(readFileSync(buildsPath(), 'utf8')))
  } catch {
    return []
  }
}

function saveBuilds(v: unknown): SavedBuild[] {
  const builds = sanitizeBuilds(v)
  try {
    writeFileSync(buildsPath(), JSON.stringify(builds, null, 2))
  } catch {
    // Not fatal: the builds just won't survive a restart.
  }
  return builds
}

// The replayed journal state, so a start only reads journals written since. Rebuilt when it doesn't match.
const replayCachePath = () => join(app.getPath('userData'), 'replay-cache.json')

/** The main bundle holds the reducer: any change to it, even in a dev build, throws the cache away. */
function replayCacheKey(): string {
  try {
    return createHash('sha256').update(app.getVersion()).update(readFileSync(__filename)).digest('hex')
  } catch {
    return `v${app.getVersion()}`
  }
}

// Surface waypoints (Waypoints tab): the player's own data, like pins.
const waypointsPath = () => join(app.getPath('userData'), 'waypoints.json')

function loadWaypoints(): Waypoints {
  try {
    return sanitizeWaypoints(JSON.parse(readFileSync(waypointsPath(), 'utf8')))
  } catch {
    return { list: [] }
  }
}

function saveWaypoints(v: unknown): Waypoints {
  waypoints = sanitizeWaypoints(v)
  try {
    writeFileSync(waypointsPath(), JSON.stringify(waypoints, null, 2))
  } catch {
    // Not fatal: the waypoints just won't survive a restart.
  }
  // The compass needs Status.json read more often only while it points somewhere.
  service?.setFastStatus(!!waypoints.active)
  for (const w of [win, overlay]) if (w && !w.isDestroyed()) w.webContents.send('waypoints:push', waypoints)
  return waypoints
}

/** Shortcut: adds a waypoint where you are and points the compass at it, to find your way back. */
function markHere(): void {
  const n = waypoints.list.filter((w) => /^Mark \d+$/.test(w.name)).length + 1
  const wp = waypointHere(service?.state.status, `Mark ${n}`, `w-${Date.now().toString(36)}`, new Date().toISOString())
  if (!wp) return
  saveWaypoints({ list: [wp, ...waypoints.list], active: wp.id })
}

// ---- Windows notifications ----

const alerts = new Alerts()
/** Held until clicked: once garbage-collected, a notification still in the Action Center ignores its click. */
const shown = new Set<Notification>()
/**
 * No notifications here: with the first one, even isSupported(), Electron points the Start Menu shortcut
 * at the running exe, and the portable version's folder is deleted when it closes.
 */
const portable = !!process.env.PORTABLE_EXECUTABLE_DIR

function notify(a: Alert, test = false): boolean {
  if (portable) return false
  if (!test && !sanitizePrefs(settings.notifications)[a.kind]) return false
  if (!Notification.isSupported()) return false
  const n = new Notification({ title: a.title, body: a.body, icon })
  shown.add(n)
  n.on('click', () => {
    shown.delete(n)
    if (!win || win.isDestroyed()) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
    win.webContents.send('nav:go', a.hash)
  })
  n.show()
  return true
}

/** Mission time runs out with no journal event, so this also runs on a timer. */
function checkAlerts(): void {
  if (!service || service.loading) return
  for (const a of alerts.check(service.state, Date.now())) notify(a)
}

/** Marks the steps the state meets as done, and returns the notification for them. */
function latchSteps(state: Snapshot['state']): Alert | undefined {
  const latched = latchQuests(quests, state)
  if (!latched) return
  const done = questAlert(quests, latched)
  saveQuests(latched)
  if (win && !win.isDestroyed()) win.webContents.send('quests:push', quests)
  return done
}

function loadSettings(): Settings {
  try {
    return JSON.parse(readFileSync(settingsPath(), 'utf8')) as Settings
  } catch {
    return {}
  }
}

function saveSettings(s: Settings): void {
  try {
    writeFileSync(settingsPath(), JSON.stringify(s, null, 2))
  } catch {
    // Not fatal: settings just won't persist.
  }
}

let win: BrowserWindow | null = null
let service: JournalService | null = null
let settings: Settings = {}
let quests: Quest[] = []
let route: Route | undefined
let waypoints: Waypoints = { list: [] }
let notes: NotesState = { current: '', show: false }

/** Update notes show once, on the first start of a newer version. A fresh install has nothing to catch up on. */
function checkNotes(hadSettings: boolean): NotesState {
  const n = notesOnStart(app.getVersion(), settings.lastSeenVersion, hadSettings)
  // A fresh install: record this version, so the next update knows where it came from.
  if (!settings.lastSeenVersion && !n.show) {
    settings.lastSeenVersion = n.current
    saveSettings(settings)
  }
  return n
}
let routeTicked = false
let overlay: BrowserWindow | null = null
let editing = false
const keys: { toggle?: string; edit?: string; mark?: string } = {}

let cacheKey = ''

/** rebuild replays every journal, so each past event reaches the route again (Route import). */
function startService(dir: string, rebuild = false): void {
  // An old replay may still be running: stop it from ticking the route or pushing stale snapshots.
  service?.removeAllListeners()
  service?.stop()
  cacheKey ||= replayCacheKey()
  service = new JournalService(dir, undefined, { path: replayCachePath(), key: cacheKey, rebuild })
  // Each replay starts with no known body; the route follows it from the events.
  const cursor: RouteCursor = {}
  service.on('event', (e: RouteEvent) => {
    if (route && tickRoute(route, e, cursor)) routeTicked = true
  })
  // Position only (Status.json): small, and sent up to every 150 ms while the compass is on.
  service.on('status', (st: Snapshot['state']['status']) => {
    for (const w of [win, overlay]) if (w && !w.isDestroyed()) w.webContents.send('status:push', st)
  })
  service.setFastStatus(!!waypoints.active)
  // The first snapshot holds everything the replay read: a step met there isn't news.
  let replayed = true
  service.on('snapshot', (snap: Snapshot) => {
    for (const w of [win, overlay]) if (w && !w.isDestroyed()) w.webContents.send('state:push', snap)
    if (routeTicked) {
      routeTicked = false
      saveRoute()
      pushRoute()
    }
    checkAlerts()
    // Checked here, not in the Quests view, so a step met while that view is closed still stays done.
    const done = latchSteps(snap.state)
    if (done && !replayed && playing(snap.state, Date.now())) notify(done)
    replayed = false
  })
  void service.start()
}

const webPreferences = (): Electron.WebPreferences => ({
  preload: join(__dirname, '../preload/index.js'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true
})

const rendererFile = () => join(__dirname, '../renderer/index.html')
const ownPage = (url: string) => isAppUrl(url, process.env.ELECTRON_RENDERER_URL, rendererFile())

function loadRoute(w: BrowserWindow, hash?: string): void {
  if (process.env.ELECTRON_RENDERER_URL) void w.loadURL(process.env.ELECTRON_RENDERER_URL + (hash ? `#${hash}` : ''))
  else void w.loadFile(rendererFile(), hash ? { hash } : undefined)
}

/** Keeps a window on the app's own page: links with target=_blank open in the browser if allowed. */
function lockNavigation(w: BrowserWindow, openLinks: boolean): void {
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (openLinks && isExternalAllowed(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  w.webContents.on('will-navigate', (e, url) => {
    if (!ownPage(url)) e.preventDefault()
  })
  w.webContents.on('will-redirect', (e, url) => {
    if (!ownPage(url)) e.preventDefault()
  })
}

/** ipcMain.handle that only answers the app's own page, never a frame from anywhere else. */
function handle(channel: string, fn: (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown): void {
  ipcMain.handle(channel, (e, ...args) => {
    const url = e.senderFrame?.url ?? ''
    if (!ownPage(url)) throw new Error(`Refused ${channel} from ${url || 'an unknown frame'}`)
    return fn(e, ...args)
  })
}

// ---- overlay ----

const clampOpacity = (o: unknown): number => (typeof o === 'number' && Number.isFinite(o) ? Math.min(1, Math.max(MIN_OPACITY, o)) : 1)

function overlayState(): OverlayState {
  return {
    visible: !!overlay && !overlay.isDestroyed() && overlay.isVisible(),
    editing,
    opacity: clampOpacity(settings.overlay?.opacity),
    blocks: sanitizeLayout(settings.overlay?.blocks),
    keys: { ...keys }
  }
}

function pushOverlayState(): void {
  const st = overlayState()
  for (const w of [win, overlay]) if (w && !w.isDestroyed()) w.webContents.send('overlay:push', st)
}

/** False when the display that saved bounds were on is gone. */
function onDisplay(b: Electron.Rectangle): boolean {
  const area = screen.getDisplayMatching(b).workArea
  return b.x < area.x + area.width && b.x + b.width > area.x && b.y < area.y + area.height && b.y + b.height > area.y
}

/** Keep saved bounds on a connected display, else fall back to the top-right of the primary one. */
function overlayBounds(): Electron.Rectangle {
  const b = settings.overlay?.bounds
  if (b && onDisplay(b)) return b
  const area = screen.getPrimaryDisplay().workArea
  return { ...OVERLAY_SIZE, x: area.x + area.width - OVERLAY_SIZE.width - 24, y: area.y + 120 }
}

function createOverlay(): BrowserWindow {
  const o = new BrowserWindow({
    ...overlayBounds(),
    minWidth: 220,
    minHeight: 120,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    show: false,
    title: 'ED Commander overlay',
    webPreferences: webPreferences()
  })
  o.setAlwaysOnTop(true, 'screen-saver')
  o.setIgnoreMouseEvents(true, { forward: true })
  o.setOpacity(clampOpacity(settings.overlay?.opacity))
  o.setMenu(null)
  lockNavigation(o, false)
  o.on('show', pushOverlayState)
  o.on('hide', pushOverlayState)
  o.on('closed', () => {
    overlay = null
    editing = false
    pushOverlayState()
  })
  loadRoute(o, 'overlay')
  return o
}

function saveOverlay(): void {
  if (!overlay || overlay.isDestroyed()) return
  settings.overlay = { ...settings.overlay, bounds: overlay.getBounds(), visible: overlay.isVisible() }
  saveSettings(settings)
}

function setOverlayVisible(show: boolean): void {
  if (show) {
    if (!overlay || overlay.isDestroyed()) overlay = createOverlay()
    const o = overlay
    // showInactive keeps focus with the game.
    if (o.webContents.isLoading()) o.once('ready-to-show', () => o.showInactive())
    else o.showInactive()
    o.setAlwaysOnTop(true, 'screen-saver')
  } else {
    if (editing) setEditing(false)
    overlay?.hide()
  }
  settings.overlay = { ...settings.overlay, visible: show }
  saveSettings(settings)
}

function setEditing(on: boolean): void {
  if (on && (!overlay || overlay.isDestroyed() || !overlay.isVisible())) setOverlayVisible(true)
  const o = overlay
  if (!o) return
  editing = on
  if (on) {
    o.setIgnoreMouseEvents(false)
    o.setFocusable(true)
    o.setResizable(true)
    o.focus()
  } else {
    o.setResizable(false)
    o.setFocusable(false)
    o.setIgnoreMouseEvents(true, { forward: true })
    o.setAlwaysOnTop(true, 'screen-saver')
    saveOverlay()
  }
  pushOverlayState()
}

const registerFirst = (list: string[], fn: () => void): string | undefined => list.find((k) => globalShortcut.register(k, fn))

function registerShortcuts(): void {
  keys.toggle = registerFirst(KEYS_TOGGLE, () => setOverlayVisible(!overlay?.isVisible()))
  keys.edit = registerFirst(KEYS_EDIT, () => setEditing(!editing))
  keys.mark = registerFirst(KEYS_MARK, markHere)
}

function createWindow(): void {
  const b = settings.bounds
  win = new BrowserWindow({
    width: b?.width ?? 1320,
    height: b?.height ?? 880,
    // Without a position, Electron centres the window on the primary display.
    ...(b && onDisplay(b) ? { x: b.x, y: b.y } : {}),
    minWidth: 760,
    minHeight: 560,
    backgroundColor: '#07090c',
    title: 'ED Commander',
    icon,
    autoHideMenuBar: true,
    show: false,
    webPreferences: webPreferences()
  })
  if (settings.maximized) win.maximize()
  win.once('ready-to-show', () => win?.show())
  win.on('close', () => {
    if (!win) return
    settings.maximized = win.isMaximized()
    if (!settings.maximized) settings.bounds = win.getBounds()
    saveSettings(settings)
  })
  // The overlay lives as long as the main window: closing the panel quits the app.
  win.on('closed', () => {
    win = null
    if (overlay && !overlay.isDestroyed()) {
      if (editing) setEditing(false)
      const visible = overlay.isVisible()
      saveOverlay()
      settings.overlay = { ...settings.overlay, visible }
      saveSettings(settings)
      overlay.destroy()
    }
  })
  lockNavigation(win, true)
  loadRoute(win)
}

if (process.platform === 'win32') app.setAppUserModelId(APP_ID)

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.focus()
  })

  app.whenReady().then(() => {
    const hadSettings = existsSync(settingsPath())
    settings = loadSettings()
    notes = checkNotes(hadSettings)
    quests = loadQuests()
    route = loadRouteFile()
    waypoints = loadWaypoints()
    // The page needs no camera, microphone, location, notifications or the like: refuse them all.
    // Windows notifications come from the main process (notify), which needs no page permission.
    // Copy prompt (Personal quests) writes to the clipboard, so that one is allowed.
    session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'clipboard-sanitized-write'))
    session.defaultSession.setPermissionCheckHandler((_wc, permission) => permission === 'clipboard-sanitized-write')
    handle('state:get', () => service?.snapshot())
    handle('folder:choose', async () => {
      const res = await dialog.showOpenDialog(win!, {
        title: 'Choose your Elite Dangerous journal folder',
        defaultPath: service?.dir,
        properties: ['openDirectory']
      })
      if (res.canceled || !res.filePaths[0]) return false
      settings.journalDir = res.filePaths[0]
      saveSettings(settings)
      startService(settings.journalDir)
      return true
    })
    handle('quests:get', () => quests)
    handle('quests:save', (_e, list: unknown) => {
      saveQuests(list)
      // A step a new quest already meets is done without a notification: nothing just happened.
      if (service && !service.loading) latchSteps(service.state)
      return quests
    })
    handle('route:get', () => route)
    /** Keeps a parsed import, then replays every journal so scans made before it tick their rows too. */
    const takeRoute = (parsed: { route: Route } | { error: string }) => {
      if ('error' in parsed) return parsed
      route = parsed.route
      tickStart(route, service?.snapshot().state.location.system)
      saveRoute()
      pushRoute()
      if (service) startService(service.dir, true)
      return { route }
    }
    handle('route:import', async () => {
      const res = await dialog.showOpenDialog(win!, {
        title: 'Import a route (Spansh CSV or saved EDGalaxy page)',
        filters: [{ name: 'Spansh CSV or EDGalaxy page', extensions: ['csv', 'html', 'htm', 'txt'] }],
        properties: ['openFile']
      })
      const file = res.filePaths[0]
      if (res.canceled || !file) return { canceled: true }
      let parsed: { route: Route } | { error: string }
      try {
        if (statSync(file).size > 5_000_000) return { error: 'The file is too large for a route.' }
        const text = readFileSync(file, 'utf8')
        const now = new Date().toISOString()
        parsed = /\.csv$/i.test(file) ? parseSpanshCsv(text, file, now) : parseEdGalaxy(text, now)
      } catch (err) {
        return { error: `Could not read the file: ${(err as Error).message}` }
      }
      return takeRoute(parsed)
    })
    // EDGalaxy results copied from the browser: the selected table's HTML, or its text.
    handle('route:paste', async () => {
      let html = ''
      try {
        for (const item of await clipboard.read()) {
          if (item.types.includes('text/html')) html += await ((await item.getType('text/html')) as Blob).text()
        }
      } catch {
        // No HTML on the clipboard: the plain text below still works.
      }
      const text = await clipboard.readText()
      const source = /<t[dr][\s>]/i.test(html) ? html : text
      if (source.length > 5_000_000) return { error: 'The clipboard holds too much for a route.' }
      if (!source.trim()) return { error: 'The clipboard is empty. Copy the EDGalaxy results table first.' }
      return takeRoute(parseEdGalaxy(source, new Date().toISOString()))
    })
    handle('route:tick', (_e, index: unknown, done: unknown) => {
      if (!route || typeof index !== 'number' || !Number.isInteger(index) || !route.rows[index]) return route
      route = setRowDone(route, index, done === true, new Date().toISOString())
      saveRoute()
      pushRoute()
      return route
    })
    handle('pins:get', () => loadPins())
    handle('pins:save', (_e, list: unknown) => savePins(list))
    handle('builds:get', () => loadBuilds())
    handle('builds:save', (_e, list: unknown) => saveBuilds(list))
    handle('notes:get', () => notes)
    handle('notes:seen', () => {
      settings.lastSeenVersion = notes.current
      saveSettings(settings)
      notes = { ...notes, show: false }
    })
    handle('notify:get', () => (portable ? null : sanitizePrefs(settings.notifications)))
    handle('notify:set', (_e, v: unknown) => {
      settings.notifications = sanitizePrefs(v)
      saveSettings(settings)
      return settings.notifications
    })
    handle('notify:test', () => notify({ kind: 'missions', title: 'ED Commander', body: 'Notifications work. This is how alerts will look.', hash: 'hud' }, true))
    handle('waypoints:get', () => waypoints)
    handle('waypoints:save', (_e, v: unknown) => saveWaypoints(v))
    handle('folder:open', () => (service ? shell.openPath(service.dir) : ''))
    handle('update:get', () => updateState())
    handle('update:install', () => installUpdate())
    handle('update:check', () => checkForUpdate())
    handle('update:skip', (_e, v: unknown) => skipUpdate(v))
    handle('overlay:get', () => overlayState())
    handle('overlay:show', (_e, show: unknown) => setOverlayVisible(show === true))
    handle('overlay:edit', (_e, on: unknown) => setEditing(on === true))
    handle('overlay:opacity', (_e, o: unknown) => {
      const v = clampOpacity(o)
      settings.overlay = { ...settings.overlay, opacity: v }
      overlay?.setOpacity(v)
      saveSettings(settings)
      pushOverlayState()
    })
    handle('overlay:layout', (_e, blocks: unknown) => {
      settings.overlay = { ...settings.overlay, blocks: sanitizeLayout(blocks) }
      saveSettings(settings)
      pushOverlayState()
    })
    // Resizing from the overlay's own grip: transparent windows have no resize border on Windows.
    handle('overlay:size', (_e, w: unknown, h: unknown) => {
      if (!overlay || !editing || typeof w !== 'number' || typeof h !== 'number' || !Number.isFinite(w) || !Number.isFinite(h)) return
      const [x, y] = overlay.getPosition()
      overlay.setBounds({ x, y, width: Math.round(Math.min(1600, Math.max(220, w))), height: Math.round(Math.min(1200, Math.max(120, h))) })
    })
    startService(settings.journalDir ?? defaultJournalDir())
    setInterval(checkAlerts, 30_000)
    createWindow()
    registerShortcuts()
    if (settings.overlay?.visible) setOverlayVisible(true)
    startUpdater({
      auto: settings.checkForUpdates !== false,
      skipped: settings.skippedUpdate,
      onChange: (st) => {
        if (win && !win.isDestroyed()) win.webContents.send('update:push', st)
      },
      onSkip: (v) => {
        settings.skippedUpdate = v
        saveSettings(settings)
      }
    })
  })

  app.on('will-quit', () => globalShortcut.unregisterAll())

  app.on('window-all-closed', () => {
    service?.stop()
    app.quit()
  })
}
