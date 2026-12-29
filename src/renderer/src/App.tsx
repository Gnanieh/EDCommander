import { lazy, Suspense, useEffect, useState } from 'react'
import type { NotesState } from '@shared/changelog'
import { shipName } from '@shared/names'
import { playing } from '@shared/notify'
import { ago, credits, num, signed } from './format'
import Hud from './views/Hud'
import Fleet, { ShipDetail } from './views/Fleet'
import Engineers from './views/Engineers'
import Inventory from './views/Inventory'
import Career from './views/Career'
import Missions from './views/Missions'
import Stations from './views/Stations'
import Colony from './views/Colony'
import StarMap from './views/StarMap'
import Route from './views/Route'
import WaypointsView from './views/Waypoints'
import Tips from './views/Tips'
// The planner carries Almanac-Core's ship data (about 1 MB), so it loads only when opened, not with the overlay.
const Planner = lazy(() => import('./views/Planner'))
import { SubNav } from './components/ui'
import { NotifySettings } from './components/NotifySettings'
import { UpdateNotes } from './components/UpdateNotes'
import { OverlayLayout } from './components/OverlayLayout'
import { UpdateCheckButton, UpdatePopup, useUpdatePrompt } from './components/UpdatePrompt'
import { keyLabel, useNow, useOverlayState, useRoute, useSnapshot, useUpdateState, useWaypoints } from './hooks'

const TABS: [string, string][] = [
  ['hud', 'Live HUD'],
  ['missions', 'Missions'],
  ['stations', 'Stations'],
  ['map', 'Map'],
  ['ships', 'Ships'],
  ['inventory', 'Inventory'],
  ['career', 'Career'],
  ['tips', 'Tips']
]

// Sections that became sub-tabs, so old links still land in the right place.
const MOVED: Record<string, string> = {
  colony: 'stations-colony',
  route: 'map-route',
  waypoints: 'map-waypoints',
  ranks: 'career-ranks',
  fleet: 'ships',
  'engineers-fleet': 'ships',
  engineers: 'ships-engineers'
}

function useHash(): string {
  const read = () => {
    const h = decodeURIComponent(location.hash.slice(1)) || 'hud'
    return MOVED[h] ?? h
  }
  const [h, setH] = useState(read)
  useEffect(() => {
    const on = () => setH(read())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return h
}

export default function App() {
  const snap = useSnapshot()
  const hash = useHash()
  const now = useNow()
  const ov = useOverlayState()
  const up = useUpdateState()
  const prompt = useUpdatePrompt(up)
  const route = useRoute()
  const waypoints = useWaypoints()
  const [notes, setNotes] = useState<NotesState>()
  const [notesOpen, setNotesOpen] = useState<'update' | 'all'>()
  const [layoutOpen, setLayoutOpen] = useState(false)
  const [notifyOpen, setNotifyOpen] = useState(false)

  // A click on a Windows notification opens its tab.
  useEffect(() => window.ed.onNavigate((h) => (location.hash = h)), [])

  // The first start after an update opens the notes once.
  useEffect(() => {
    void window.ed.notes.get().then((n) => {
      setNotes(n)
      if (n.show) setNotesOpen('update')
    })
  }, [])
  const closeNotes = () => {
    if (notes?.show) {
      void window.ed.notes.seen()
      setNotes({ ...notes, show: false })
    }
    setNotesOpen(undefined)
  }

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [hash])

  if (!snap) return <div className="boot">Starting…</div>
  const { state: s, meta } = snap

  if (meta.error) {
    return (
      <div className="boot">
        <h1>Journal folder not found</h1>
        <p>{meta.error}</p>
        <p className="dim">Elite Dangerous writes its journals to Saved Games\Frontier Developments\Elite Dangerous. Pick that folder, or wherever you keep a copy.</p>
        <button className="btn primary" onClick={() => void window.ed.chooseFolder()}>Choose folder</button>
      </div>
    )
  }
  if (meta.loading && !s.commander.name) {
    return <div className="boot"><h1>Reading journals…</h1><p className="dim">{meta.files} files in {meta.dir}</p></div>
  }

  const cur = s.currentShipId != null ? s.ships[String(s.currentShipId)] : undefined
  const tab = hash.startsWith('ship-') ? 'ships' : hash.split('-')[0]
  const sub = hash.startsWith('ship-') ? 'fleet' : hash.split('-')[1]
  const live = playing(s, now)
  const delta = s.commander.credits != null && s.session.startCredits != null ? s.commander.credits - s.session.startCredits : 0

  let view
  if (tab === 'missions') view = <Missions s={s} now={now} sub={sub ?? 'active'} />
  else if (tab === 'stations') {
    view = (
      <>
        <SubNav base="stations" cur={sub ?? 'stations'} subs={[['stations', 'Stations'], ['colony', 'Colonisation']]} />
        {sub === 'colony' ? <Colony s={s} now={now} /> : <Stations s={s} now={now} />}
      </>
    )
  } else if (tab === 'map') {
    view = (
      <>
        <SubNav base="map" cur={sub ?? 'map'} subs={[['map', 'Map'], ['route', 'Route'], ['waypoints', 'Waypoints']]} />
        {sub === 'route' ? <Route route={route} />
          : sub === 'waypoints' ? <WaypointsView s={s} waypoints={waypoints} markKey={ov?.keys.mark} />
          : <StarMap s={s} />}
      </>
    )
  } else if (tab === 'ships') {
    view = (
      <>
        <SubNav base="ships" cur={sub ?? 'fleet'} subs={[['fleet', 'Fleet', num(Object.keys(s.ships).length)], ['planner', 'Planner'], ['engineers', 'Engineers']]} />
        {hash.startsWith('ship-') ? <ShipDetail s={s} id={hash.slice(5)} />
          : sub === 'planner' ? <Suspense fallback={<p className="dim">Loading the planner…</p>}><Planner s={s} arg={hash.split('-')[2]} /></Suspense>
          : sub === 'engineers' ? <Engineers s={s} />
          : <Fleet s={s} />}
      </>
    )
  } else if (tab === 'inventory') view = <Inventory s={s} sub={sub ?? 'materials'} />
  else if (tab === 'career') view = <Career s={s} sub={sub ?? 'overview'} />
  else if (tab === 'tips') view = <Tips sub={sub ?? 'recent'} />
  else view = <Hud s={s} now={now} />

  return (
    <>
      <header className="top">
        <div className="wrap hd">
          <div>
            <h1>CMDR {s.commander.name}</h1>
            <p>
              {cur ? `${cur.name ? cur.name + ' · ' : ''}${shipName(cur.type)}${cur.ident ? ' ' + cur.ident : ''}` : 'No ship'}
              {s.location.system ? ` · ${s.location.system}` : ''}
              {s.powerplay ? ` · ${s.powerplay.power}` : ''}
            </p>
          </div>
          <div className="figs">
            <div><b>{credits(s.commander.credits)}</b><span>Credits</span></div>
            {delta !== 0 ? <div><b className={delta > 0 ? 'up' : 'down'}>{signed(delta)}</b><span>This session</span></div> : null}
            <div>
              <b className={live ? 'live' : 'off'}><i className="dot" />{live ? 'Live' : 'Offline'}</b>
              <span>{live ? `Last event ${ago(s.lastEventAt, now)}` : `Last played ${ago(s.lastEventAt, now)}`}</span>
            </div>
          </div>
        </div>
      </header>
      <nav aria-label="Sections">
        <div className="wrap tabs">
          {TABS.map(([id, label]) => (
            <a key={id} href={`#${id}`} className={tab === id ? 'on' : ''} aria-current={tab === id ? 'page' : undefined}>{label}</a>
          ))}
        </div>
      </nav>
      {/* Keyed by section, so each switch replays the short entrance in styles.css. */}
      <main className="wrap view" key={tab}>{view}</main>
      <footer>
        <div className="wrap ft">
          <span title={meta.dir}>
            Journals: {meta.dir} · {meta.files} files · {s.eventsProcessed.toLocaleString('en-GB')} events{up ? ` · v${up.current}` : ''}
          </span>
          <span className="ft-b">
            {up?.status === 'ready' ? (
              <button className="btn sm primary" onClick={() => void window.ed.update.install()} title="Closes the app, installs the update and opens it again">
                Restart to update to v{up.version}
              </button>
            ) : up?.status === 'downloading' ? (
              <button className="btn sm upd" aria-haspopup="dialog" onClick={() => void prompt.check()} title="Shows the update and what's new">
                Downloading v{up.version}… {up.percent ?? 0}%
              </button>
            ) : up?.status === 'available' && up.manualUrl ? (
              <a className="btn sm primary" href={up.manualUrl} target="_blank" rel="noreferrer" title="Opens the release page in your browser">
                v{up.version} available
              </a>
            ) : null}
            {ov ? (
              <>
                <button className="btn sm" aria-pressed={ov.visible} onClick={() => void window.ed.overlay.show(!ov.visible)} title={`Shows the HUD over the game in borderless or windowed mode (exclusive fullscreen can't be overlaid). Shortcut: ${keyLabel(ov.keys.toggle)}`}>
                  {ov.visible ? 'Hide overlay' : 'Show overlay'}
                </button>
                <button className="btn sm" aria-pressed={ov.editing} onClick={() => void window.ed.overlay.edit(!ov.editing)} title={`Unlocks the overlay so you can move, resize and fade it. Shortcut: ${keyLabel(ov.keys.edit)}`}>
                  {ov.editing ? 'Lock overlay' : 'Move overlay'}
                </button>
                <button className="btn sm" aria-haspopup="dialog" onClick={() => setLayoutOpen(true)} title="Choose which blocks the overlay shows, and in what order">
                  Layout
                </button>
              </>
            ) : null}
            <button className="btn sm" aria-haspopup="dialog" onClick={() => setNotifyOpen(true)} title="Choose which Windows notifications to show">Notifications</button>
            <button className="btn sm" aria-haspopup="dialog" onClick={() => setNotesOpen('all')}>Update notes</button>
            <UpdateCheckButton up={up} checking={prompt.checking} result={prompt.result} onCheck={() => void prompt.check()} />
            <button className="btn sm" onClick={() => void window.ed.openFolder()}>Open folder</button>
            <button className="btn sm" onClick={() => void window.ed.chooseFolder()}>Change folder</button>
          </span>
        </div>
      </footer>
      {notesOpen && notes ? <UpdateNotes mode={notesOpen} current={notes.current} updatedFrom={notes.updatedFrom} onClose={closeNotes} /> : null}
      {notifyOpen ? <NotifySettings onClose={() => setNotifyOpen(false)} /> : null}
      {prompt.open && up?.version ? <UpdatePopup up={{ ...up, version: up.version }} onClose={prompt.close} /> : null}
      {layoutOpen && ov ? <OverlayLayout blocks={ov.blocks} onClose={() => setLayoutOpen(false)} /> : null}
    </>
  )
}
