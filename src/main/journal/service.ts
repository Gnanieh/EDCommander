import { EventEmitter } from 'node:events'
import { open, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { StringDecoder } from 'node:string_decoder'
import type { CommanderState, Snapshot } from '../../shared/types'
import { listJournals } from './folder'
import { applyCargoFile, applyEvent, applyLockerFile, applyNavRouteFile, applyStatusFile, createState, type JEvent } from './reducer'

const COMPANIONS: Record<string, (s: ReturnType<typeof createState>, j: JEvent) => void> = {
  'Status.json': applyStatusFile,
  'Cargo.json': applyCargoFile,
  'ShipLocker.json': (s, j) => applyLockerFile(s, j, 'locker'),
  'Backpack.json': (s, j) => applyLockerFile(s, j, 'backpack'),
  'NavRoute.json': applyNavRouteFile
}

/** Where to keep the replay cache, and what it must match to be used. */
export interface ReplayCacheOptions {
  path: string
  /** Changes whenever the reducer might: a cache written under another key is ignored. */
  key: string
  /** Replay everything (so every event is emitted again) and write a fresh cache. */
  rebuild?: boolean
}

interface CachedFile { name: string; size: number; mtimeMs: number }
interface ReplayCache { v: number; key: string; dir: string; files: CachedFile[]; state: CommanderState }

const CACHE_VERSION = 1

/**
 * Replays every journal in the folder into one state object, then follows the
 * newest journal and the companion JSON files while the game runs.
 * Emits 'snapshot' (throttled) whenever the state changes.
 * Emits 'event' with each journal event, replayed or live, after the state has applied it.
 *
 * With a cache, the state after every journal but the newest is saved once the replay is done,
 * with each of those files' size and mtime. The next start loads it, if those files are unchanged,
 * and reads only the journals after them: their events are the only ones emitted.
 */
export class JournalService extends EventEmitter {
  state = createState()
  error?: string
  loading = true
  files = 0
  /** Journals taken from the cache instead of read, on the last start. */
  cachedFiles = 0

  private current?: string
  private offset = 0
  private partial = ''
  private decoder = new StringDecoder('utf8')
  private mtimes = new Map<string, number>()
  private timers: NodeJS.Timeout[] = []
  private emitTimer?: NodeJS.Timeout
  private busyJournal = false
  private busyFiles = false
  private stopped = false

  constructor(
    readonly dir: string,
    private readonly pollMs = { journal: 1000, files: 500 },
    private readonly cache?: ReplayCacheOptions
  ) {
    super()
  }

  async start(): Promise<void> {
    try {
      const files = await listJournals(this.dir)
      this.files = files.length
      const stats = await Promise.all(files.map(async (f) => {
        const st = await stat(f)
        return { name: basename(f), size: st.size, mtimeMs: st.mtimeMs }
      }))
      const skip = await this.loadCache(stats)
      this.cachedFiles = skip
      for (let i = skip; i < files.length; i++) {
        // Everything but the newest journal is finished: that state is what the cache keeps.
        if (i === files.length - 1 && i > skip) await this.saveCache(stats.slice(0, i))
        const f = files[i]
        this.current = f
        this.offset = 0
        this.partial = ''
        this.decoder = new StringDecoder('utf8')
        await this.readNew(f, false)
      }
      await this.pollCompanions(true)
    } catch (err) {
      this.error = (err as NodeJS.ErrnoException).code === 'ENOENT'
        ? `Journal folder not found: ${this.dir}`
        : `Could not read journals: ${(err as Error).message}`
    }
    this.loading = false
    this.emitNow()
    if (this.error) return
    this.timers.push(
      setInterval(() => void this.pollJournal(), this.pollMs.journal),
      setInterval(() => void this.pollCompanions(false), this.pollMs.files)
    )
  }

  /** How many leading journals the cache covers, after loading its state; 0 if it can't be used. */
  private async loadCache(files: CachedFile[]): Promise<number> {
    if (!this.cache || this.cache.rebuild) return 0
    try {
      const c = JSON.parse(await readFile(this.cache.path, 'utf8')) as ReplayCache
      if (c?.v !== CACHE_VERSION || c.key !== this.cache.key || c.dir !== this.dir || !Array.isArray(c.files) || !c.state) return 0
      // The newest journal is never cached: it may still be growing.
      if (c.files.length === 0 || c.files.length >= files.length) return 0
      const same = c.files.every((f, i) => f.name === files[i].name && f.size === files[i].size && f.mtimeMs === files[i].mtimeMs)
      if (!same) return 0
      this.state = c.state
      return c.files.length
    } catch {
      // Missing or unreadable: replay from the start and write a new one.
      return 0
    }
  }

  private async saveCache(files: CachedFile[]): Promise<void> {
    // A replay stopped for a newer one (route import, another folder) leaves the cache to it.
    if (!this.cache || this.stopped) return
    const c: ReplayCache = { v: CACHE_VERSION, key: this.cache.key, dir: this.dir, files, state: this.state }
    const tmp = `${this.cache.path}.tmp`
    try {
      await writeFile(tmp, JSON.stringify(c))
      await rename(tmp, this.cache.path)
    } catch {
      // Not fatal: the next start just replays everything.
    }
  }

  stop(): void {
    this.stopped = true
    for (const t of this.timers) clearInterval(t)
    this.timers = []
    if (this.emitTimer) clearTimeout(this.emitTimer)
    this.removeAllListeners()
  }

  snapshot(): Snapshot {
    return { state: this.state, meta: { dir: this.dir, error: this.error, loading: this.loading, files: this.files, cachedFiles: this.cachedFiles } }
  }

  /** Exposed for tests: process any new journal lines and companion files now. */
  async tick(): Promise<void> {
    await this.pollJournal()
    await this.pollCompanions(false)
  }

  private async pollJournal(): Promise<void> {
    if (this.busyJournal) return
    this.busyJournal = true
    try {
      const files = await listJournals(this.dir)
      const newest = files.at(-1)
      if (newest && newest !== this.current) {
        if (this.current) await this.readNew(this.current, true)
        this.current = newest
        this.offset = 0
        this.partial = ''
        this.decoder = new StringDecoder('utf8')
        this.files = files.length
      }
      if (this.current) await this.readNew(this.current, true)
    } catch {
      // Folder briefly unavailable; try again on the next poll.
    } finally {
      this.busyJournal = false
    }
  }

  private async readNew(file: string, live: boolean): Promise<void> {
    const size = (await stat(file)).size
    if (size < this.offset) {
      this.offset = 0
      this.partial = ''
    }
    if (size === this.offset) return
    const fh = await open(file, 'r')
    try {
      const len = size - this.offset
      const buf = Buffer.alloc(len)
      const { bytesRead } = await fh.read(buf, 0, len, this.offset)
      this.offset += bytesRead
      this.consume(this.decoder.write(buf.subarray(0, bytesRead)), live)
    } finally {
      await fh.close()
    }
  }

  private consume(text: string, live: boolean): void {
    const lines = (this.partial + text).split(/\r?\n/)
    this.partial = lines.pop() ?? ''
    let changed = false
    for (const line of lines) {
      const t = line.trim()
      if (!t) continue
      try {
        const e = JSON.parse(t) as JEvent
        applyEvent(this.state, e)
        this.emit('event', e)
        changed = true
      } catch {
        // Skip a malformed line rather than stopping the replay.
      }
    }
    if (changed && live) this.scheduleEmit()
  }

  private async pollCompanions(force: boolean): Promise<void> {
    if (this.busyFiles) return
    this.busyFiles = true
    let changed = false
    try {
      for (const [name, apply] of Object.entries(COMPANIONS)) {
        const path = join(this.dir, name)
        let mtime: number
        try {
          mtime = (await stat(path)).mtimeMs
        } catch {
          continue
        }
        if (!force && this.mtimes.get(name) === mtime) continue
        try {
          const text = await readFile(path, 'utf8')
          if (!text.trim()) continue
          apply(this.state, JSON.parse(text) as JEvent)
          this.mtimes.set(name, mtime)
          changed = true
        } catch {
          // The game may be mid-write; leave the mtime unrecorded so we retry.
        }
      }
    } finally {
      this.busyFiles = false
    }
    if (changed && !force) this.scheduleEmit()
  }

  private scheduleEmit(): void {
    if (this.emitTimer) return
    this.emitTimer = setTimeout(() => {
      this.emitTimer = undefined
      this.emitNow()
    }, 150)
  }

  private emitNow(): void {
    this.emit('snapshot', this.snapshot())
  }
}
