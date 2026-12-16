import { createElement, useEffect, useState, type ReactNode } from 'react'

// Almanac-Core's top and bottom hull schematics, about 90 KB each, loaded only for the hull on screen.
const FILES = import.meta.glob<string>('../../../../node_modules/@elite-dangerous-almanac/core/assets/ships/*/schematic-*.svg', { query: '?raw', import: 'default' })

/** Lowercase hull symbol → its two views. */
const VIEWS = new Map<string, { top?: () => Promise<string>; bottom?: () => Promise<string> }>()
for (const [path, load] of Object.entries(FILES)) {
  const m = /ships\/([^/]+)\/schematic-(top|bottom)\.svg$/.exec(path)
  if (!m) continue
  const v = VIEWS.get(m[1].toLowerCase()) ?? {}
  v[m[2] as 'top' | 'bottom'] = load
  VIEWS.set(m[1].toLowerCase(), v)
}

// The SVG is drawn as React elements from an allow-list of tags and attributes, never inserted as markup.
const TAGS = new Set(['svg', 'g', 'path', 'circle'])
const ATTRS: Record<string, string> = {
  viewBox: 'viewBox', d: 'd', cx: 'cx', cy: 'cy', r: 'r', fill: 'fill', 'fill-opacity': 'fillOpacity', 'fill-rule': 'fillRule',
  stroke: 'stroke', 'stroke-width': 'strokeWidth', 'stroke-linejoin': 'strokeLinejoin', 'stroke-linecap': 'strokeLinecap',
  'data-journal-slot': 'data-slot', 'data-feature': 'data-feature'
}

interface Shape {
  tag: string
  props: Record<string, string>
  kids: Shape[]
}

function parse(text: string): Shape | undefined {
  const walk = (el: Element): Shape | undefined => {
    if (!TAGS.has(el.localName)) return undefined
    const props: Record<string, string> = {}
    for (const a of el.attributes) if (ATTRS[a.name]) props[ATTRS[a.name]] = a.value
    return { tag: el.localName, props, kids: [...el.children].map(walk).filter((x): x is Shape => !!x) }
  }
  const root = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement
  return root.localName === 'svg' ? walk(root) : undefined
}

const parsed = new Map<string, Promise<[Shape?, Shape?]>>()
function load(ship: string): Promise<[Shape?, Shape?]> {
  const key = ship.toLowerCase()
  let p = parsed.get(key)
  if (!p) {
    const v = VIEWS.get(key)
    p = Promise.all([v?.top?.().then(parse), v?.bottom?.().then(parse)])
    parsed.set(key, p)
  }
  return p
}

/**
 * The hull from above and below. The slot in `hot` lights up; clicking a hardpoint or
 * utility mount calls `onPick` with its slot key.
 */
export default function Schematic({ ship, hot, labels, onPick }: {
  ship: string
  hot?: string
  /** Lowercase slot key → its label, for the tooltip. */
  labels: Map<string, string>
  onPick: (slot: string) => void
}) {
  const [views, setViews] = useState<[Shape?, Shape?]>()
  useEffect(() => {
    let alive = true
    setViews(undefined)
    void load(ship).then((v) => alive && setViews(v))
    return () => {
      alive = false
    }
  }, [ship])
  if (!views || (!views[0] && !views[1])) return null

  const lit = hot?.toLowerCase()
  const draw = (n: Shape, key: number): ReactNode => {
    const slot = n.props['data-slot']
    const kids = n.kids.map(draw)
    if (!slot) return createElement(n.tag, { ...n.props, key }, ...kids)
    const k = slot.toLowerCase()
    return createElement(
      n.tag,
      { ...n.props, key, className: k === lit ? 'slot hot' : 'slot', onClick: () => onPick(slot) },
      createElement('title', null, labels.get(k) ?? slot),
      ...kids
    )
  }
  return (
    <div className="pschem" aria-hidden="true">
      {views.map((v, i) => (v ? <div key={i}>{draw(v, i)}<span className="dim sm">{i ? 'Below' : 'Above'}</span></div> : null))}
    </div>
  )
}
