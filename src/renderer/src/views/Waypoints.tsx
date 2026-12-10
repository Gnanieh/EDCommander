import { useState } from 'react'
import type { CommanderState } from '@shared/types'
import {
  formatBearing, formatCoords, formatDistance, guide, parseCoords, sameBody, waypointHere,
  type Waypoint, type Waypoints
} from '@shared/waypoints'
import { CompassArrow, guidanceText, side } from '../components/Compass'
import { Empty, Panel } from '../components/ui'
import { keyLabel } from '../hooks'

const newId = () => `w-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

export default function WaypointsView({ s, waypoints, markKey }: { s: CommanderState; waypoints: Waypoints; markKey?: string }) {
  const st = s.status
  const active = waypoints.list.find((w) => w.id === waypoints.active)
  const save = (w: Waypoints) => void window.ed.waypoints.save(w)
  const follow = (id?: string) => save({ ...waypoints, active: id })
  const add = (wp: Waypoint, andFollow: boolean) => save({ list: [wp, ...waypoints.list], active: andFollow ? wp.id : waypoints.active })
  const remove = (id: string) => save({ list: waypoints.list.filter((w) => w.id !== id), active: waypoints.active === id ? undefined : waypoints.active })
  const here = st && st.latitude != null && st.longitude != null && st.bodyName ? st : undefined

  return (
    <>
      <h2 className="title">{active ? `Following ${active.name}` : 'Surface waypoints'}</h2>
      <div className="grid2 mb">
        <Follow wp={active} s={s} onStop={() => follow(undefined)} />
        <Panel title="Where you are">
          {here ? (
            <dl className="ro">
              <div><dt>Body</dt><dd>{here.bodyName}</dd></div>
              <div><dt>Coordinates</dt><dd>{formatCoords(here.latitude!, here.longitude!)}</dd></div>
              {here.heading != null ? <div><dt>Heading</dt><dd>{formatBearing(here.heading)}</dd></div> : null}
              {here.altitude != null ? <div><dt>Altitude</dt><dd>{formatDistance(here.altitude)}</dd></div> : null}
            </dl>
          ) : (
            <Empty>No position yet. The game gives one when you're near a planet: flying low, landed, in the SRV or on foot.</Empty>
          )}
          <div className="wp-acts">
            <button
              className="btn sm primary"
              disabled={!here}
              onClick={() => {
                const n = waypoints.list.filter((w) => /^Mark \d+$/.test(w.name)).length + 1
                const wp = waypointHere(st, `Mark ${n}`, newId(), new Date().toISOString())
                if (wp) add(wp, true)
              }}
              title="Adds a waypoint where you are and points the compass at it, so you can find your way back"
            >
              Mark here
            </button>
            <span className="dim sm">In game: {keyLabel(markKey)}</span>
          </div>
        </Panel>
      </div>
      <AddForm here={here} onAdd={add} />
      <List waypoints={waypoints} s={s} onFollow={follow} onRemove={remove} />
    </>
  )
}

function Follow({ wp, s, onStop }: { wp?: Waypoint; s: CommanderState; onStop: () => void }) {
  if (!wp) {
    return (
      <Panel title="Compass">
        <Empty>Follow a waypoint and the compass points to it, here and on the overlay. Add one below, paste coordinates from a guide, or mark where you stand.</Empty>
      </Panel>
    )
  }
  const g = guide(s.status, wp)
  return (
    <Panel title="Compass" aside={<button className="btn sm" onClick={onStop}>Stop following</button>}>
      <div className="wp-follow">
        <CompassArrow g={g} size={150} />
        <div>
          <p className="wp-name">{wp.name}</p>
          <p className="wp-read" role="status">{guidanceText(g, wp)}</p>
          {g.kind === 'ok' && !g.arrived && g.relative != null ? <p className="dim">Turn: {side(g.relative)}</p> : null}
          {g.kind === 'ok' && g.relative == null ? <p className="dim sm">No heading from the game: the arrow points with north up.</p> : null}
          <p className="dim sm">{wp.body} · {formatCoords(wp.lat, wp.lon)}</p>
        </div>
      </div>
    </Panel>
  )
}

function AddForm({ here, onAdd }: { here?: CommanderState['status']; onAdd: (wp: Waypoint, follow: boolean) => void }) {
  const [name, setName] = useState('')
  const [body, setBody] = useState('')
  const [coords, setCoords] = useState('')
  const parsed = parseCoords(coords)
  const bodyName = body.trim() || here?.bodyName || ''
  const ready = !!name.trim() && !!bodyName && !!parsed

  const submit = (follow: boolean) => {
    if (!parsed || !ready) return
    onAdd({ id: newId(), name: name.trim(), body: bodyName, lat: parsed.lat, lon: parsed.lon, at: new Date().toISOString() }, follow)
    setName('')
    setCoords('')
    setBody('')
  }

  return (
    <Panel title="Add a waypoint" className="mb">
      <div className="qfields">
        <label className="qfield">
          <span className="dim sm">Name</span>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Crashed ship, settlement, Stratum colony…" maxLength={60} />
        </label>
        <label className="qfield">
          <span className="dim sm">Body</span>
          <input type="text" value={body} onChange={(e) => setBody(e.target.value)} placeholder={here?.bodyName ?? 'e.g. Gliese 875 1 a'} maxLength={80} />
        </label>
        <label className="qfield">
          <span className="dim sm">Coordinates: latitude, longitude</span>
          <input type="text" value={coords} onChange={(e) => setCoords(e.target.value)} placeholder="Paste from a guide, e.g. -12.3456, 45.6789" maxLength={120} aria-invalid={!!coords.trim() && !parsed} />
        </label>
      </div>
      <div className="qfoot">
        <span className="dim sm">
          {coords.trim() && !parsed
            ? 'Couldn’t read two numbers there: latitude (−90 to 90), then longitude (−180 to 180).'
            : parsed
              ? `Reads as ${formatCoords(parsed.lat, parsed.lon)}${bodyName ? ` on ${bodyName}` : ''}`
              : 'The body defaults to the one you’re near.'}
        </span>
        <span className="wp-acts">
          <button className="btn sm" disabled={!here} onClick={() => here && setCoords(formatCoords(here.latitude!, here.longitude!))} title="Fills in where you are">
            Use my position
          </button>
          <button className="btn" disabled={!ready} onClick={() => submit(false)}>Add</button>
          <button className="btn primary" disabled={!ready} onClick={() => submit(true)}>Add and follow</button>
        </span>
      </div>
    </Panel>
  )
}

function List({ waypoints, s, onFollow, onRemove }: { waypoints: Waypoints; s: CommanderState; onFollow: (id?: string) => void; onRemove: (id: string) => void }) {
  const [copied, setCopied] = useState<string>()
  if (!waypoints.list.length) return null
  const copy = async (w: Waypoint) => {
    await navigator.clipboard.writeText(formatCoords(w.lat, w.lon))
    setCopied(w.id)
  }
  return (
    <Panel className="scroll" title={`${waypoints.list.length} waypoint${waypoints.list.length === 1 ? '' : 's'}`}>
      <table className="wps">
        <thead>
          <tr><th>Name</th><th>Body</th><th>Coordinates</th><th className="r">From you</th><th className="r">Actions</th></tr>
        </thead>
        <tbody>
          {waypoints.list.map((w) => {
            const g = guide(s.status, w)
            const on = w.id === waypoints.active
            const away = g.kind === 'ok' ? (g.distance != null ? formatDistance(g.distance) : formatBearing(g.bearing)) : sameBody(s.status?.bodyName, w.body) ? '–' : 'Other body'
            return (
              <tr key={w.id} className={on ? 'on' : ''}>
                <td><b>{w.name}</b></td>
                <td>{w.body}</td>
                <td className="num">{formatCoords(w.lat, w.lon)}</td>
                <td className="r">{away}</td>
                <td className="r wp-row">
                  <button className="btn sm" aria-pressed={on} onClick={() => onFollow(on ? undefined : w.id)}>{on ? 'Following' : 'Follow'}</button>
                  <button className="btn sm" onClick={() => void copy(w)}>{copied === w.id ? 'Copied' : 'Copy'}</button>
                  <button className="btn sm" onClick={() => onRemove(w.id)} aria-label={`Delete ${w.name}`}>Delete</button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </Panel>
  )
}
