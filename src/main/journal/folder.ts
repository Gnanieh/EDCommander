import { readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

export function defaultJournalDir(): string {
  const base = process.env.USERPROFILE ?? homedir()
  return join(base, 'Saved Games', 'Frontier Developments', 'Elite Dangerous')
}

/** Sort key that copes with both journal name formats:
 *  Journal.2026-11-30T182303.01.log (since 2022) and Journal.211130182303.01.log (older). */
export function journalKey(name: string): string {
  const neu = name.match(/^Journal\.(\d{4}-\d{2}-\d{2}T\d{6})\.(\d+)\.log$/)
  if (neu) return `${neu[1]}.${neu[2].padStart(2, '0')}`
  const old = name.match(/^Journal\.(\d{2})(\d{2})(\d{2})(\d{6})\.(\d+)\.log$/)
  if (old) return `20${old[1]}-${old[2]}-${old[3]}T${old[4]}.${old[5].padStart(2, '0')}`
  return ''
}

export async function listJournals(dir: string): Promise<string[]> {
  const names = await readdir(dir)
  return names
    .filter((n) => journalKey(n))
    .sort((a, b) => journalKey(a).localeCompare(journalKey(b)))
    .map((n) => join(dir, n))
}
