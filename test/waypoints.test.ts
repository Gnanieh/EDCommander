import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { LiveStatus } from '../src/shared/types'
import {
  bearing, distance, formatBearing, formatDistance, guide, parseCoords, sameBody, sanitizeWaypoints, waypointHere, type Waypoint
} from '../src/shared/waypoints'
import { JournalService } from '../src/main/journal/service'

const R = 6_371_000
const wp: Waypoint = { id: 'a', name: 'Camp', body: 'Gliese 875 1 a', lat: 0, lon: 1, at: '2026-12-10T00:00:00Z' }
const st = (o: Partial<LiveStatus>): LiveStatus => ({ timestamp: '2026-12-10T00:00:00Z', flags: 1, flags2: 0, ...o })

describe('coordinates', () => {
  it('reads the usual ways guides write them', () => {
    expect(parseCoords('-12.3456, 45.6789')).toEqual({ lat: -12.3456, lon: 45.6789 })
    expect(parseCoords('Lat: 12.5 Lon: -170.25')).toEqual({ lat: 12.5, lon: -170.25 })
    expect(parseCoords('12.5° / 33.1°')).toEqual({ lat: 12.5, lon: 33.1 })
    expect(parseCoords('12,5 33,1')).toEqual({ lat: 12.5, lon: 33.1 })
    expect(parseCoords('12.5 S, 33.1 W')).toEqual({ lat: -12.5, lon: -33.1 })
    expect(parseCoords('12.5,33.1')).toEqual({ lat: 12.5, lon: 33.1 })
  })

  it('refuses text without two valid numbers', () => {
    expect(parseCoords('')).toBeUndefined()
    expect(parseCoords('12.5')).toBeUndefined()
    expect(parseCoords('95, 10')).toBeUndefined()
    expect(parseCoords('10, 200')).toBeUndefined()
  })

  it('measures great-circle distance and bearing', () => {
    expect(distance(0, 0, 0, 90, R)).toBeCloseTo((Math.PI / 2) * R, 0)
    expect(distance(10, 20, 10, 20, R)).toBe(0)
    expect(bearing(0, 0, 0, 90)).toBeCloseTo(90)
    expect(bearing(0, 0, 10, 0)).toBeCloseTo(0)
    expect(bearing(0, 0, -10, 0)).toBeCloseTo(180)
    expect(bearing(0, 0, 0, -10)).toBeCloseTo(270)
  })

  it('formats distances and bearings', () => {
    expect(formatDistance(349.6)).toBe('350 m')
    expect(formatDistance(4_240)).toBe('4.2 km')
    expect(formatDistance(126_400)).toBe('126 km')
    expect(formatBearing(47)).toBe('NE 47°')
    expect(formatBearing(359.7)).toBe('N 0°')
  })
})

describe('guidance', () => {
  it('needs a position on the same body', () => {
    expect(guide(undefined, wp).kind).toBe('no-position')
    expect(guide(st({}), wp).kind).toBe('no-position')
    expect(guide(st({ latitude: 0, longitude: 0, bodyName: 'Other 2' }), wp)).toEqual({ kind: 'other-body', here: 'Other 2' })
    expect(sameBody(' gliese 875  1 A ', 'Gliese 875 1 a')).toBe(true)
  })

  it('points relative to your heading', () => {
    const g = guide(st({ latitude: 0, longitude: 0, bodyName: 'Gliese 875 1 a', heading: 45, planetRadius: 1_000_000 }), wp)
    if (g.kind !== 'ok') throw new Error(g.kind)
    expect(g.bearing).toBeCloseTo(90)
    expect(g.relative).toBeCloseTo(45)
    expect(g.distance).toBeCloseTo((Math.PI / 180) * 1_000_000, 0)
    expect(g.arrived).toBe(false)
  })

  it('works without a heading or radius, and says when you arrive', () => {
    const g = guide(st({ latitude: 0, longitude: 0, bodyName: wp.body }), wp)
    if (g.kind !== 'ok') throw new Error(g.kind)
    expect(g.relative).toBeUndefined()
    expect(g.distance).toBeUndefined()
    const near = guide(st({ latitude: 0, longitude: 0.9999, bodyName: wp.body, planetRadius: 1_000_000 }), wp)
    expect(near.kind === 'ok' && near.arrived).toBe(true)
  })
})

describe('saved waypoints', () => {
  it('keeps only valid entries and a real active id', () => {
    const out = sanitizeWaypoints({
      list: [wp, { ...wp, id: 'a' }, { ...wp, id: 'b', lat: 91 }, { ...wp, id: 'c', name: '' }, { ...wp, id: 'd', at: 'nope' }, 'junk'],
      active: 'b'
    })
    expect(out.list.map((w) => w.id)).toEqual(['a', 'd'])
    expect(out.list[1].at).toBe(new Date(0).toISOString())
    expect(out.active).toBeUndefined()
    expect(sanitizeWaypoints({ list: [wp], active: 'a' }).active).toBe('a')
    expect(sanitizeWaypoints(null)).toEqual({ list: [], active: undefined })
  })

  it('marks where you stand only with a position and a body', () => {
    expect(waypointHere(st({ latitude: 1, longitude: 2 }), 'Mark 1', 'x', 't')).toBeUndefined()
    expect(waypointHere(st({ latitude: 1, longitude: 2, bodyName: 'B 1' }), 'Mark 1', 'x', 't')).toEqual({ id: 'x', name: 'Mark 1', body: 'B 1', lat: 1, lon: 2, at: 't' })
  })
})

describe('live status from the journal service', () => {
  const line = (o: Record<string, unknown>) => JSON.stringify(o) + '\r\n'
  const status = (lat: number, extra: Record<string, unknown> = {}) =>
    JSON.stringify({ timestamp: new Date().toISOString(), event: 'Status', Flags: 2097152, Latitude: lat, Longitude: 5, Heading: 10, PlanetRadius: 1_000_000, BodyName: 'B 1', ...extra })

  it('sends only the status when just your position moved, and a snapshot for anything else', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'edc-wp-'))
    await writeFile(join(dir, 'Journal.2026-12-10T100000.01.log'), line({ timestamp: '2026-12-10T10:00:00Z', event: 'Fileheader', part: 1 }))
    await writeFile(join(dir, 'Status.json'), status(1))
    const svc = new JournalService(dir, { journal: 60_000, files: 60_000 })
    await svc.start()
    expect(svc.state.status?.planetRadius).toBe(1_000_000)
    const seen: string[] = []
    svc.on('status', () => seen.push('status'))
    svc.on('snapshot', () => seen.push('snapshot'))

    // mtime must change for the file to be read again.
    const bump = async (text: string) => {
      await new Promise((r) => setTimeout(r, 20))
      await writeFile(join(dir, 'Status.json'), text)
    }
    await bump(status(2))
    await svc.tick()
    await new Promise((r) => setTimeout(r, 250))
    expect(seen).toEqual(['status'])
    expect(svc.state.status?.latitude).toBe(2)

    await bump(status(2, { Flags: 2097152 | 1 }))
    await svc.tick()
    await new Promise((r) => setTimeout(r, 250))
    expect(seen).toEqual(['status', 'status', 'snapshot'])
    svc.stop()
  })

  it('reads Status.json quickly while following a waypoint', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'edc-wp-'))
    await writeFile(join(dir, 'Journal.2026-12-10T100000.01.log'), line({ timestamp: '2026-12-10T10:00:00Z', event: 'Fileheader', part: 1 }))
    await writeFile(join(dir, 'Status.json'), status(1))
    const svc = new JournalService(dir, { journal: 60_000, files: 60_000, status: 30 })
    await svc.start()
    svc.setFastStatus(true)
    await new Promise((r) => setTimeout(r, 20))
    await writeFile(join(dir, 'Status.json'), status(3))
    await new Promise((r) => setTimeout(r, 200))
    expect(svc.state.status?.latitude).toBe(3)
    svc.setFastStatus(false)
    await new Promise((r) => setTimeout(r, 20))
    await writeFile(join(dir, 'Status.json'), status(4))
    await new Promise((r) => setTimeout(r, 200))
    expect(svc.state.status?.latitude).toBe(3)
    svc.stop()
  })
})
