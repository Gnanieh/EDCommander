import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defaultJournalDir } from './journal/folder'
import { JournalService } from './journal/service'
import icon from '../../resources/icon.ico?asset'

// Must match build.appId so the taskbar groups the window with the installed shortcut.
const APP_ID = 'dev.sigis.edcommander'

interface Settings { journalDir?: string; bounds?: Electron.Rectangle; maximized?: boolean }

const settingsPath = () => join(app.getPath('userData'), 'settings.json')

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

function startService(dir: string): void {
  service?.stop()
  service = new JournalService(dir)
  service.on('snapshot', (snap) => {
    if (win && !win.isDestroyed()) win.webContents.send('state:push', snap)
  })
  void service.start()
}

function createWindow(): void {
  win = new BrowserWindow({
    width: settings.bounds?.width ?? 1320,
    height: settings.bounds?.height ?? 880,
    x: settings.bounds?.x,
    y: settings.bounds?.y,
    minWidth: 760,
    minHeight: 560,
    backgroundColor: '#07090c',
    title: 'ED Commander',
    icon,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  if (settings.maximized) win.maximize()
  win.once('ready-to-show', () => win?.show())
  win.on('close', () => {
    if (!win) return
    settings.maximized = win.isMaximized()
    if (!settings.maximized) settings.bounds = win.getBounds()
    saveSettings(settings)
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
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
    settings = loadSettings()
    ipcMain.handle('state:get', () => service?.snapshot())
    ipcMain.handle('folder:choose', async () => {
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
    ipcMain.handle('folder:open', () => (service ? shell.openPath(service.dir) : ''))
    startService(settings.journalDir ?? defaultJournalDir())
    createWindow()
  })

  app.on('window-all-closed', () => {
    service?.stop()
    app.quit()
  })
}
