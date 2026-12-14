import type { ReactNode } from 'react'
import type { ModuleEng } from '@shared/types'
import { blueprintName } from '@shared/names'
import { inaraStation, inaraSystem, spanshSearch } from '../links'

export function Pips({ n, max = 5 }: { n: number; max?: number }) {
  return (
    <span className="pips" aria-label={`Grade ${n} of ${max}`}>
      {Array.from({ length: max }, (_, i) => <i key={i} className={i < n ? 'f' : ''} />)}
    </span>
  )
}

export function Bar({ value, tone = 'blue', label }: { value: number; tone?: 'blue' | 'orange' | 'red' | 'green'; label?: string }) {
  return (
    <div className={`bar ${tone}`} role="meter" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      {/* scaleX, not width: a transform animates on the GPU without re-laying out the page. */}
      <i style={{ transform: `scaleX(${Math.max(0, Math.min(100, value)) / 100})` }} />
    </div>
  )
}

export function Fig({ value, label, sub }: { value: ReactNode; label: string; sub?: ReactNode }) {
  return (
    <div className="fig-n">
      <b>{value}</b>
      <span>{label}</span>
      {sub ? <small>{sub}</small> : null}
    </div>
  )
}

export function Panel({ title, aside, children, className = '' }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`panel ${className}`}>
      {title || aside ? (
        <header className="ph">
          {title ? <h3>{title}</h3> : <span />}
          {aside}
        </header>
      ) : null}
      {children}
    </section>
  )
}

export function EngTag({ eng }: { eng?: ModuleEng }) {
  if (!eng) return <span className="none">Not engineered</span>
  const q = Math.round(eng.quality * 100)
  return (
    <span className="eng">
      <Pips n={eng.level} />
      {blueprintName(eng.blueprint)} G{eng.level}
      {q < 100 ? <span className="dim"> ({q}%)</span> : null}
      {eng.engineer ? <span className="dim"> · {eng.engineer}</span> : null}
      {eng.experimental ? <span className="x"> · {eng.experimental}</span> : null}
    </span>
  )
}

/** Inara and Spansh search links for a station or a system; they open in the browser. */
export function ExtLinks({ name, kind, className = '' }: { name?: string; kind: 'station' | 'system'; className?: string }) {
  if (!name) return null
  const inara = kind === 'station' ? inaraStation(name) : inaraSystem(name)
  return (
    <span className={`ext ${className}`}>
      <a href={inara} target="_blank" rel="noreferrer" title={`Look up ${name} on Inara`}>Inara</a>
      <a href={spanshSearch(name)} target="_blank" rel="noreferrer" title={`Look up ${name} on Spansh`}>Spansh</a>
    </span>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>
}

/** Sub-tabs under a section. The first entry is the section's own page, at #base; the others are at #base-id. */
export function SubNav({ base, subs, cur }: { base: string; subs: [id: string, label: string, count?: ReactNode][]; cur: string }) {
  return (
    <div className="subnav" role="tablist">
      {subs.map(([id, label, n], i) => (
        <a key={id} role="tab" aria-selected={cur === id} href={i === 0 ? `#${base}` : `#${base}-${id}`} className={cur === id ? 'on' : ''}>
          {label}{n != null ? <span className="cnt">{n}</span> : null}
        </a>
      ))}
    </div>
  )
}
