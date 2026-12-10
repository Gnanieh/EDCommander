import { useRef } from 'react'
import { formatBearing, formatDistance, type Guidance, type Waypoint } from '@shared/waypoints'

/**
 * Keeps an angle continuous across north, so the arrow turns 2° from 359° to 1°
 * instead of spinning the long way round.
 */
function useTurn(angle: number): number {
  const last = useRef<number | undefined>(undefined)
  const prev = last.current
  let next = angle
  if (prev != null) {
    const delta = ((((angle - prev) % 360) + 540) % 360) - 180
    next = prev + delta
  }
  last.current = next
  return next
}

/**
 * The compass arrow. With a heading it points where the waypoint is from where you face
 * (up = straight ahead); without one it points to the bearing with north up.
 */
export function CompassArrow({ g, size = 120 }: { g: Guidance; size?: number }) {
  const ok = g.kind === 'ok'
  const angle = ok ? (g.relative ?? g.bearing) : 0
  const turn = useTurn(angle)
  const faced = ok && g.relative != null
  const label = !ok ? 'No direction' : g.arrived ? 'You are at the waypoint' : faced ? `Waypoint ${side(angle)}` : `Bearing ${Math.round(angle)}°`
  return (
    <svg className={`compass${ok ? '' : ' idle'}${ok && g.arrived ? ' here' : ''}`} width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={label}>
      <circle cx="50" cy="50" r="46" className="c-ring" />
      {/* A tick for straight ahead (or north, without a heading). */}
      <path d="M50 2 L50 10" className="c-tick" />
      {!faced && ok ? <text x="50" y="21" className="c-n">N</text> : null}
      {ok && g.arrived ? (
        <circle cx="50" cy="50" r="12" className="c-dot" />
      ) : (
        <g className="c-arrow" style={{ transform: `rotate(${turn}deg)` }}>
          <path d="M50 14 L66 62 L50 53 L34 62 Z" />
        </g>
      )}
    </svg>
  )
}

/** Where the waypoint is from where you face: "ahead", "behind", "47° right", "30° left". */
export function side(relative: number): string {
  const r = Math.round(relative) % 360
  if (r <= 10 || r >= 350) return 'ahead'
  if (r >= 170 && r <= 190) return 'behind'
  return r < 180 ? `${r}° right` : `${360 - r}° left`
}

/** One line on where the waypoint is, for the overlay and the app. */
export function guidanceText(g: Guidance, wp: Waypoint): string {
  if (g.kind === 'no-position') return `Fly close to ${wp.body} to get a direction`
  if (g.kind === 'other-body') return `On ${wp.body}${g.here ? `; you're near ${g.here}` : ''}`
  if (g.arrived) return "You're there"
  const d = g.distance != null ? formatDistance(g.distance) : 'distance unknown'
  return `${d} · ${formatBearing(g.bearing)}`
}
