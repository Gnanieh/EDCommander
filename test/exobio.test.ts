import { describe, expect, it } from 'vitest'
import { applyEvent, applyStatusFile, createState, type JEvent } from '../src/main/journal/reducer'
import { spacing, spacingVerdict } from '../src/shared/exobio'

const R = 1_000_000
const status = (lat: number, lon: number, timestamp = '2026-12-11T21:00:00Z'): JEvent =>
  ({ timestamp, event: 'Status', Flags: 1, Flags2: 0, Latitude: lat, Longitude: lon, PlanetRadius: R, BodyName: 'LHS 1918 B 3' })
const scan = (ScanType: string, timestamp = '2026-12-11T21:00:00Z'): JEvent => ({
  timestamp, event: 'ScanOrganic', ScanType, Genus: '$Codex_Ent_Stratum_Genus_Name;', Genus_Localised: 'Stratum',
  Species: '$Codex_Ent_Stratum_07_Name;', Species_Localised: 'Stratum Tectonicas', SystemAddress: 9, Body: 5
})

describe('exobiology sample spacing', () => {
  it('records where each sample was taken and measures from there', () => {
    const s = createState()
    applyStatusFile(s, status(10, 20))
    applyEvent(s, scan('Log'))
    expect(s.bioScan).toMatchObject({ body: 'LHS 1918 B 3', points: [{ lat: 10, lon: 20 }] })

    // 0.02° on a 1,000 km radius is 349 m: short of Stratum's 500 m.
    applyStatusFile(s, status(10.02, 20))
    let sp = spacing(s.bioScan, s.status)!
    expect(sp.min).toBe(500)
    expect(Math.round(sp.nearest)).toBe(349)
    expect(Math.round(sp.samples[0].bearing)).toBe(180)
    expect(sp.clear).toBe(false)
    expect(spacingVerdict(sp, s.bioScan!)).toBe('Move 151 m more')

    applyStatusFile(s, status(10.03, 20))
    sp = spacing(s.bioScan, s.status)!
    expect(sp.clear).toBe(true)
    expect(spacingVerdict(sp, s.bioScan!)).toBe('Far enough for sample 2')
    applyEvent(s, scan('Sample'))
    // Back near the first sample: clear of the second isn't enough.
    applyStatusFile(s, status(10.005, 20))
    sp = spacing(s.bioScan, s.status)!
    expect(sp.samples).toHaveLength(2)
    expect(sp.clear).toBe(false)

    applyEvent(s, scan('Analyse'))
    expect(spacing(s.bioScan, s.status)).toBeUndefined()
  })

  it('records no position from a Status.json written after the sample, as in a replay', () => {
    const s = createState()
    applyStatusFile(s, status(10, 20, '2026-12-12T09:00:00Z'))
    applyEvent(s, scan('Log'))
    expect(s.bioScan?.points).toEqual([])
    expect(spacing(s.bioScan, s.status)).toBeUndefined()
  })

  it('says nothing on another body', () => {
    const s = createState()
    applyStatusFile(s, status(10, 20))
    applyEvent(s, scan('Log'))
    applyStatusFile(s, { ...status(10, 20), BodyName: 'LHS 1918 B 4' })
    expect(spacing(s.bioScan, s.status)).toBeUndefined()
  })
})
