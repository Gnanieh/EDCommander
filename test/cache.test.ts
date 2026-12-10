import { appendFile, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { JournalService, type ReplayCacheOptions } from '../src/main/journal/service'

const line = (o: Record<string, unknown>) => JSON.stringify(o) + '\r\n'

/** One play session: header, load, a jump and a material pickup. */
function session(day: number, system: string, iron: number): string {
  const t = (m: number) => `2026-11-${String(day).padStart(2, '0')}T10:${String(m).padStart(2, '0')}:00Z`
  return [
    { timestamp: t(0), event: 'Fileheader', part: 1 },
    { timestamp: t(1), event: 'Commander', FID: 'F1', Name: 'Test' },
    { timestamp: t(2), event: 'LoadGame', Commander: 'Test', Ship: 'krait_mkii', ShipID: 3, Credits: 1000 * day },
    { timestamp: t(3), event: 'FSDJump', StarSystem: system, StarPos: [day, 0, 0], JumpDist: 10 },
    { timestamp: t(4), event: 'MaterialCollected', Category: 'Raw', Name: 'iron', Count: iron }
  ].map(line).join('')
}

const name = (day: number) => `Journal.2026-11-${String(day).padStart(2, '0')}T100000.01.log`

async function folder(days: number[]): Promise<{ dir: string; cache: string }> {
  const dir = await mkdtemp(join(tmpdir(), 'edc-cache-'))
  for (const d of days) await writeFile(join(dir, name(d)), session(d, `Sys ${d}`, d))
  return { dir, cache: join(dir, 'replay-cache.json') }
}

async function run(dir: string, cache?: ReplayCacheOptions): Promise<{ svc: JournalService; events: string[] }> {
  const svc = new JournalService(dir, { journal: 60_000, files: 60_000 }, cache)
  const events: string[] = []
  svc.on('event', (e: { event: string; timestamp: string }) => events.push(`${e.timestamp} ${e.event}`))
  await svc.start()
  svc.stop()
  return { svc, events }
}

describe('replay cache', () => {
  it('loads the cached state and reads only the newest journal, ending in the same state', async () => {
    const { dir, cache } = await folder([1, 2, 3])
    const full = await run(dir)
    const first = await run(dir, { path: cache, key: 'k' })
    expect(first.svc.cachedFiles).toBe(0)
    const saved = JSON.parse(await readFile(cache, 'utf8'))
    expect(saved.files.map((f: { name: string }) => f.name)).toEqual([name(1), name(2)])

    const second = await run(dir, { path: cache, key: 'k' })
    expect(second.svc.cachedFiles).toBe(2)
    expect(second.events).toHaveLength(5)
    expect(second.events[0]).toContain('2026-11-03')
    expect(second.svc.state).toEqual(full.svc.state)
    expect(second.svc.state.materials.Raw.iron).toBe(6)
    expect(second.svc.state.eventsProcessed).toBe(15)
  })

  it('grows the cache when new journals arrive', async () => {
    const { dir, cache } = await folder([1, 2])
    await run(dir, { path: cache, key: 'k' })
    await writeFile(join(dir, name(3)), session(3, 'Sys 3', 3))
    await writeFile(join(dir, name(4)), session(4, 'Sys 4', 4))
    const next = await run(dir, { path: cache, key: 'k' })
    expect(next.svc.cachedFiles).toBe(1)
    expect(next.svc.state).toEqual((await run(dir)).svc.state)
    const after = await run(dir, { path: cache, key: 'k' })
    expect(after.svc.cachedFiles).toBe(3)
    expect(after.svc.state.location.system).toBe('Sys 4')
  })

  it('replays everything when a cached journal changed', async () => {
    const { dir, cache } = await folder([1, 2, 3])
    await run(dir, { path: cache, key: 'k' })
    await appendFile(join(dir, name(1)), line({ timestamp: '2026-11-01T10:30:00Z', event: 'MaterialCollected', Category: 'Raw', Name: 'iron', Count: 100 }))
    const next = await run(dir, { path: cache, key: 'k' })
    expect(next.svc.cachedFiles).toBe(0)
    expect(next.svc.state.materials.Raw.iron).toBe(106)
  })

  it('replays everything for another key, folder, a rebuild or a broken file', async () => {
    const { dir, cache } = await folder([1, 2, 3])
    await run(dir, { path: cache, key: 'k' })
    expect((await run(dir, { path: cache, key: 'other' })).svc.cachedFiles).toBe(0)
    // 'other' rewrote it; under 'k' again it no longer matches.
    expect((await run(dir, { path: cache, key: 'k' })).svc.cachedFiles).toBe(0)

    const rebuilt = await run(dir, { path: cache, key: 'k', rebuild: true })
    expect(rebuilt.svc.cachedFiles).toBe(0)
    expect(rebuilt.events).toHaveLength(15)
    expect((await run(dir, { path: cache, key: 'k' })).svc.cachedFiles).toBe(2)

    const elsewhere = await folder([1, 2, 3])
    expect((await run(elsewhere.dir, { path: cache, key: 'k' })).svc.cachedFiles).toBe(0)

    await writeFile(cache, '{"v":1,"key":"k",')
    const broken = await run(dir, { path: cache, key: 'k' })
    expect(broken.svc.cachedFiles).toBe(0)
    expect(broken.svc.state.materials.Raw.iron).toBe(6)
  })

  it('never uses a cache that would cover the newest journal', async () => {
    const { dir, cache } = await folder([1, 2, 3])
    await run(dir, { path: cache, key: 'k' })
    // Two journals left: the cache covers both, so neither would be read again.
    const { rm } = await import('node:fs/promises')
    await rm(join(dir, name(3)))
    const next = await run(dir, { path: cache, key: 'k' })
    expect(next.svc.cachedFiles).toBe(0)
    expect(next.svc.state.location.system).toBe('Sys 2')
  })
})
