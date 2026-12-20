import { useRef } from 'react'
import type { CommanderState } from '@shared/types'
import { credits, day } from '../format'
import { useSize } from '../hooks'

type Point = CommanderState['wealth'][number]

const H = 220
/** Room for the value labels on the left and the dates underneath. */
const L = 66, R = 10, T = 10, B = 28

/**
 * Total assets (orange) and credits (blue), one point per play day. Play days are evenly spaced:
 * by time, a long break would crowd the rest into a corner. Drawn at the panel's real width, so text keeps its size.
 */
export default function WealthChart({ points, label }: { points: Point[]; label: string }) {
  const box = useRef<HTMLDivElement>(null)
  const { w } = useSize(box)

  let content = null
  if (w > L + R && points.length > 1) {
    const max = Math.max(1, ...points.map((p) => Math.max(p.assets, p.credits)))
    const X = (i: number) => L + (i / (points.length - 1)) * (w - L - R)
    const Y = (v: number) => T + (1 - v / max) * (H - T - B)
    const line = (k: 'assets' | 'credits') => points.map((p, i) => `${X(i).toFixed(1)},${Y(p[k]).toFixed(1)}`).join(' ')
    const tip = (p: Point) => `${day(p.t)}\nTotal assets ${credits(p.assets)}\nCredits ${credits(p.credits)}`
    content = (
      <>
        <g className="grid">
          {[0, max / 2, max].map((v) => (
            <g key={v}>
              <line x1={L} x2={w - R} y1={Y(v)} y2={Y(v)} />
              <text x={L - 8} y={Y(v) + 4} className="ax" textAnchor="end">{credits(v)}</text>
            </g>
          ))}
        </g>
        <text x={L} y={H - 6} className="ax">{day(points[0].t)}</text>
        <text x={w - R} y={H - 6} className="ax" textAnchor="end">{day(points[points.length - 1].t)}</text>
        <polyline className="ln bl" points={line('credits')} />
        <polyline className="ln or" points={line('assets')} />
        {(['credits', 'assets'] as const).map((k) =>
          points.map((p, i) => (
            <circle key={`${k}${p.t}`} cx={X(i)} cy={Y(p[k])} r={3} className={`pt ${k === 'assets' ? 'or' : 'bl'}`}>
              <title>{tip(p)}</title>
            </circle>
          ))
        )}
      </>
    )
  }

  return (
    <div className="wchart" ref={box}>
      <svg width="100%" height={H} role="img" aria-label={label}>{content}</svg>
    </div>
  )
}
