export const num = (n: number | undefined, digits = 0): string =>
  n == null || Number.isNaN(n) ? '–' : n.toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits })

/** 42192917 -> "42.19 M", 1500 -> "1,500" */
export function credits(n: number | undefined): string {
  if (n == null) return '–'
  const a = Math.abs(n)
  if (a >= 1e9) return `${(n / 1e9).toFixed(2)} B`
  if (a >= 1e6) return `${(n / 1e6).toFixed(2)} M`
  if (a >= 1e4) return `${(n / 1e3).toFixed(1)} k`
  return num(n)
}

export const signed = (n: number): string => (n > 0 ? '+' : n < 0 ? '−' : '') + credits(Math.abs(n))

export function ago(iso: string | undefined, now = Date.now()): string {
  if (!iso) return '–'
  const s = Math.max(0, (now - Date.parse(iso)) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return `${Math.floor(s / 86400)} d ago`
}

export const clock = (iso: string): string =>
  new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

/** "2026-06-04" or a journal timestamp -> "4 Jun 2026", the UTC date. */
export const day = (d?: string): string | undefined =>
  d ? new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : undefined

export const dateTime = (iso: string | undefined): string =>
  iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–'

export function duration(sec: number | undefined): string {
  if (!sec) return '–'
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  return h ? `${num(h)} h ${m} min` : `${m} min`
}

/** Milliseconds left -> "42 min", "5 h 12 min", "2 d 3 h" */
export function timeLeft(ms: number): string {
  const m = Math.max(0, Math.floor(ms / 60_000))
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} h ${m % 60} min`
  return `${Math.floor(h / 24)} d ${h % 24} h`
}

export const pct = (v: number, max: number): number => (max > 0 ? Math.max(0, Math.min(100, (v / max) * 100)) : 0)
