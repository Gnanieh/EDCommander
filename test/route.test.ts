import { appendFile, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { JournalService } from '../src/main/journal/service'
import { nextRow, parseEdGalaxy, parseSpanshCsv, routeName, sanitizeRoute, setRowDone, tickRoute, tickStart, type Route, type RouteCursor, type RouteEvent } from '../src/shared/route'

const IMPORTED = '2026-12-08T12:00:00Z'
const ev = (event: string, rest: Record<string, unknown> = {}, timestamp = '2026-12-08T20:00:00Z'): RouteEvent => ({ timestamp, event, ...rest })

function parse(csv: string, file = 'route.csv'): Route {
  const res = parseSpanshCsv(csv, file, IMPORTED)
  if ('error' in res) throw new Error(res.error)
  return res.route
}

function replay(route: Route, events: RouteEvent[]): Route {
  const cur: RouteCursor = {}
  for (const e of events) tickRoute(route, e, cur)
  return route
}

// Spansh exobiology download, first rows, CRLF and a trailing newline as the site writes it.
const EXO = [
  '"System Name","Body Name","Body Subtype","Distance To Arrival","Landmark Subtype","Value","Count","Jumps"',
  '"Korwei","Korwei 2","High metal content world","282.6752","Stratum Tectonicas","19010800","46","1"',
  '"Eta Cephei","Eta Cephei 3 e","Icy body","1424.688517","Recepta Conditivus","14313700","46","1"',
  '"Psi Capricorni","Psi Capricorni 4 a","Rocky body","5016.035627","Clypeus Speculumi","16202800","62","1"',
  '"Psi Capricorni","Psi Capricorni 4 a","Rocky body","5016.035627","Aleoida Gravis","12934900","57","0"',
  ''
].join('\r\n')

const organic = (species: string, scanType = 'Analyse') => ev('ScanOrganic', { ScanType: scanType, Species: '$Codex_Ent_x;', Species_Localised: species, SystemAddress: 1, Body: 2 })

describe('Spansh routes', () => {
  it('reads an exobiology CSV as a bio route with every column kept', () => {
    const r = parse(EXO, 'C:\\Users\\x\\exobiology-Sol-72BFBCE2-F329-11F1-8CCE-F01FAE56E2A2.csv')
    expect(r.name).toBe('exobiology-Sol')
    expect(r.kind).toBe('bio')
    expect(r.columns).toHaveLength(8)
    expect(r.rows).toHaveLength(4)
    expect(r.rows[0]).toMatchObject({ system: 'Korwei', body: 'Korwei 2', species: 'Stratum Tectonicas' })
    expect(r.rows[3].cells[5]).toBe('12934900')
  })

  it('picks the done rule from the columns', () => {
    expect(parse('"System Name","Distance To Arrival","Distance Remaining","Neutron Star","Jumps"\n"Sol","0","100","No","0"\n"Achenar","5","95","Yes","3"').kind).toBe('system')
    expect(parse('"System Name","Body Name","Body Subtype","Is Terraformable","Distance To Arrival","Estimated Scan Value","Estimated Mapping Value","Jumps"\n"Sol","Mars","Rocky body","Yes","800","500000","1500000","1"').kind).toBe('body')
    expect(parse('"System Name","Distance","Distance Remaining","Fuel Used","Icy Ring","Pristine","Restock Tritium"\n"Sol","0","500","0","No","No","Yes"').kind).toBe('system')
  })

  it('keeps commas and quotes inside quoted cells', () => {
    const r = parse('"System Name","Note"\n"Sol","a, ""b"""')
    expect(r.rows[0].cells[1]).toBe('a, "b"')
  })

  it('rejects a file without a System Name column or without rows', () => {
    expect(parseSpanshCsv('a,b\n1,2', 'x.csv', IMPORTED)).toHaveProperty('error')
    expect(parseSpanshCsv('"System Name","Jumps"\n', 'x.csv', IMPORTED)).toHaveProperty('error')
  })

  it('ticks a bio row when the species is analysed on that body, old scans included', () => {
    // The order of the owner's real journal: arrive, approach, touch down, three samples.
    const r = replay(parse(EXO), [
      ev('FSDJump', { StarSystem: 'Korwei', Body: 'Korwei' }, '2026-12-08T10:00:00Z'),
      ev('ApproachBody', { StarSystem: 'Korwei', Body: 'Korwei 2' }, '2026-12-08T10:05:00Z'),
      ev('Touchdown', { StarSystem: 'Korwei', Body: 'Korwei 2', BodyID: 2 }, '2026-12-08T10:06:00Z'),
      { ...organic('Stratum Tectonicas', 'Log'), timestamp: '2026-12-08T10:10:00Z' },
      { ...organic('Stratum Tectonicas', 'Sample'), timestamp: '2026-12-08T10:15:00Z' },
      { ...organic('Stratum Tectonicas'), timestamp: '2026-12-08T10:20:00Z' }
    ])
    expect(r.rows[0].done).toBe('2026-12-08T10:20:00Z')
    expect(nextRow(r)).toBe(1)
  })

  it('ticks the body the samples came from when the analysis lands after you left', () => {
    const csv = '"System Name","Body Name","Landmark Subtype"\n"S1","S1 1","Bacterium Cerbrus"\n"S2","S2 1","Bacterium Cerbrus"'
    const r = replay(parse(csv), [
      ev('ApproachBody', { Body: 'S1 1' }),
      organic('Bacterium Cerbrus', 'Log'),
      organic('Bacterium Cerbrus', 'Sample'),
      ev('LeaveBody', { Body: 'S1 1' }),
      ev('FSDJump', { StarSystem: 'S2' }),
      ev('ApproachBody', { Body: 'S2 1' }),
      organic('Bacterium Cerbrus')
    ])
    expect(r.rows.map((x) => !!x.done)).toEqual([true, false])
  })

  it('needs the right species and the right body', () => {
    const r = replay(parse(EXO), [
      ev('ApproachBody', { Body: 'Psi Capricorni 4 a' }),
      organic('Aleoida Gravis'),
      ev('LeaveBody', { Body: 'Psi Capricorni 4 a' }),
      organic('Recepta Conditivus')
    ])
    expect(r.rows.map((x) => !!x.done)).toEqual([false, false, false, true])
  })

  it('ticks a body row when that body is scanned', () => {
    const r = replay(parse('"System Name","Body Name","Jumps"\n"Sol","Mars","1"\n"Sol","Venus","0"'), [ev('Scan', { ScanType: 'Detailed', BodyName: 'Mars' })])
    expect(r.rows.map((x) => !!x.done)).toEqual([true, false])
  })

  it('ticks a system row only for jumps after the import', () => {
    const route = parse('"System Name","Jumps"\n"Sol","0"\n"Achenar","3"\n"Shinrarta Dezhra","2"')
    const r = replay(route, [
      ev('FSDJump', { StarSystem: 'Achenar' }, '2026-12-01T10:00:00Z'),
      ev('FSDJump', { StarSystem: 'Sol' }, '2026-12-09T10:00:00Z'),
      ev('CarrierJump', { StarSystem: 'Shinrarta Dezhra' }, '2026-12-09T11:00:00Z')
    ])
    expect(r.rows.map((x) => !!x.done)).toEqual([true, false, true])
  })

  it('ticks the start system on import only when you are in it', () => {
    const csv = '"System Name","Jumps"\n"Sol","0"\n"Achenar","3"'
    const here = parse(csv)
    tickStart(here, 'Sol')
    expect(here.rows.map((x) => x.done)).toEqual([IMPORTED, undefined])
    const away = parse(csv)
    tickStart(away, 'Achenar')
    tickStart(away, undefined)
    expect(away.rows.some((x) => x.done)).toBe(false)
    // A body still has to be scanned, even when you're in its system.
    const bodies = parse('"System Name","Body Name"\n"Sol","Mars"')
    tickStart(bodies, 'Sol')
    expect(bodies.rows[0].done).toBeUndefined()
  })

  it('ticks one row per jump when a route visits a system twice', () => {
    const route = parse('"System Name","Jumps"\n"Sol","0"\n"Achenar","3"\n"Sol","3"\n"Lave","2"')
    tickStart(route, 'Sol')
    replay(route, [ev('FSDJump', { StarSystem: 'Achenar' }, '2026-12-09T10:00:00Z')])
    expect(nextRow(route)).toBe(2)
    replay(route, [ev('FSDJump', { StarSystem: 'Sol' }, '2026-12-09T11:00:00Z')])
    expect(nextRow(route)).toBe(3)
  })

  it('does not count a jump again when a restart replays the newest journal', () => {
    const route = parse('"System Name","Jumps"\n"Sol","0"\n"Achenar","3"\n"Sol","3"')
    const jumps = [ev('FSDJump', { StarSystem: 'Sol' }, '2026-12-09T10:00:00Z')]
    replay(route, jumps)
    replay(route, jumps)
    expect(route.rows.map((x) => !!x.done)).toEqual([true, false, false])
  })

  it('lets a manual tick or untick win over the journal', () => {
    let r = parse(EXO)
    r = setRowDone(r, 0, false, '2026-12-09T00:00:00Z')
    r = setRowDone(r, 1, true, '2026-12-09T00:00:00Z')
    replay(r, [ev('ApproachBody', { Body: 'Korwei 2' }), organic('Stratum Tectonicas')])
    expect(r.rows[0]).toMatchObject({ done: undefined, manual: true })
    expect(r.rows[1]).toMatchObject({ done: '2026-12-09T00:00:00Z', manual: true })
  })

  it('keeps a stored route and rejects broken ones', () => {
    const r = parse(EXO)
    r.rows[0].done = '2026-12-08T10:20:00Z'
    expect(sanitizeRoute(JSON.parse(JSON.stringify(r)))).toEqual(JSON.parse(JSON.stringify(r)))
    expect(sanitizeRoute({ ...r, kind: 'other' })).toBeUndefined()
    expect(sanitizeRoute({ ...r, rows: [{ system: 7 }] })).toBeUndefined()
    expect(sanitizeRoute(null)).toBeUndefined()
  })

  it('names the route after the file', () => {
    expect(routeName('neutron-Sol-Colonia.csv')).toBe('neutron-Sol-Colonia')
    expect(routeName('.csv')).toBe('Spansh route')
  })

  it('ticks rows from a journal replay and from live lines, as the main process does', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'edc-route-'))
    const line = (o: object) => JSON.stringify(o) + '\r\n'
    const file = join(dir, 'Journal.2026-12-08T180243.01.log')
    await writeFile(file, line({ timestamp: '2026-12-08T10:05:00Z', event: 'ApproachBody', Body: 'Korwei 2' }) + line({ ...organic('Stratum Tectonicas'), timestamp: '2026-12-08T10:20:00Z' }))
    const route = parse(EXO)
    const cursor: RouteCursor = {}
    const svc = new JournalService(dir, { journal: 60_000, files: 60_000 })
    svc.on('event', (e: RouteEvent) => tickRoute(route, e, cursor))
    await svc.start()
    expect(route.rows[0].done).toBe('2026-12-08T10:20:00Z')
    await appendFile(file, line({ timestamp: '2026-12-08T11:00:00Z', event: 'ApproachBody', Body: 'Eta Cephei 3 e' }) + line({ ...organic('Recepta Conditivus'), timestamp: '2026-12-08T11:10:00Z' }))
    await svc.tick()
    expect(route.rows[1].done).toBe('2026-12-08T11:10:00Z')
    svc.stop()
  })
})

// EDGalaxy.net results, first rows as the page writes them (the owner's paste, 2026-12-13).
const ico = '<i class="fa-solid fa-fw fa-external-link-alt"></i>'
const tr = (sys: string, dist: string, jumps: string, bodies: string) =>
  `<tr><td class="col-1"><input type="checkbox" onclick="navigator.clipboard.writeText('${sys}');"></td><td><a href="https://spansh.co.uk/system/1" target="_blank">${ico} ${sys}</a></td><td class="col-1">${dist}</td><td class="col-1">${jumps}</td><td class="col">${bodies}</td></tr>`
const body = (b: string, ls: string) => `<a href="https://spansh.co.uk/body/1" target="_blank">${ico} Body  ${b}</a> (${ls} ls)`
const EDG = '<div class="table-responsive"><table class="table mb-3 "><thead class="thead-light"><tr><th></th><th>System</th><th>Dist.</th><th>Jumps</th><th>Bodies</th></tr></thead><tbody>' +
  tr('Synuefe AA-P c22-7', '0 Ly', '-', '') +
  tr('Synuefe CI-H d11-35', '23 Ly', '1', body('2', '1562')) +
  tr('Synuefe WT-F b44-1', '50.3 Ly', '1', body('AB 1', '25')) +
  tr('Synuefe VT-F b44-2', '47.7 Ly', '1', `${body('A 7', '249')}, ${body('B 3', '2520')}`) +
  tr('IC 2391 Sector DL-Y c35', '103.2 Ly', '1', body('B 5', '8250')) +
  '</tbody></table></div>'

function edg(text: string): Route {
  const res = parseEdGalaxy(text, IMPORTED)
  if ('error' in res) throw new Error(res.error)
  return res.route
}

describe('EDGalaxy tables', () => {
  it('reads the page HTML as a body route, one row per body', () => {
    const r = edg(EDG)
    expect(r.kind).toBe('body')
    expect(r.name).toBe('EDGalaxy from Synuefe AA-P c22-7')
    expect(r.columns).toEqual(['System Name', 'Body Name', 'Distance To Arrival', 'Distance (Ly)', 'Jumps'])
    expect(r.rows.map((x) => x.body)).toEqual([
      'Synuefe CI-H d11-35 2', 'Synuefe WT-F b44-1 AB 1', 'Synuefe VT-F b44-2 A 7', 'Synuefe VT-F b44-2 B 3', 'IC 2391 Sector DL-Y c35 B 5'
    ])
    expect(r.rows[3].cells).toEqual(['Synuefe VT-F b44-2', 'Synuefe VT-F b44-2 B 3', '2520', '47.7', '1'])
  })

  it('reads the text a browser copies from the selected table', () => {
    const text = [
      '\tSystem\tDist.\tJumps\tBodies',
      '\t\uF35D Synuefe AA-P c22-7\t0 Ly\t-\t',
      '\t\uF35D Synuefe CI-H d11-35\t23 Ly\t1\t\uF35D Body  2 (1562 ls)',
      '\t Synuefe VT-F b44-2\t47.7 Ly\t1\t Body  A 7 (249 ls),  Body  B 3 (2,520 ls)'
    ].join('\r\n')
    const r = edg(text)
    expect(r.rows.map((x) => [x.system, x.body, x.cells[2]])).toEqual([
      ['Synuefe CI-H d11-35', 'Synuefe CI-H d11-35 2', '1562'],
      ['Synuefe VT-F b44-2', 'Synuefe VT-F b44-2 A 7', '249'],
      ['Synuefe VT-F b44-2', 'Synuefe VT-F b44-2 B 3', '2520']
    ])
  })

  it('makes a system route when no row lists bodies', () => {
    const r = edg('<table><tr><td></td><td>Sol</td><td>0 Ly</td><td>-</td></tr><tr><td></td><td>Achenar</td><td>12.5 Ly</td><td>1</td></tr></table>')
    expect(r.kind).toBe('system')
    expect(r.rows.map((x) => x.cells)).toEqual([['Sol', '0', ''], ['Achenar', '12.5', '1']])
  })

  it('ticks a body when the journal scans it', () => {
    const r = replay(edg(EDG), [ev('Scan', { BodyName: 'Synuefe VT-F b44-2 B 3' })])
    expect(r.rows.filter((x) => x.done).map((x) => x.body)).toEqual(['Synuefe VT-F b44-2 B 3'])
  })

  it('rejects text with no table', () => {
    expect(parseEdGalaxy('hello', IMPORTED)).toHaveProperty('error')
    expect(parseEdGalaxy('', IMPORTED)).toHaveProperty('error')
  })
})
