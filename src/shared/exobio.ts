import type { BioScan, BodyBio, LiveStatus } from './types'
import { bearing, distance, formatDistance, sameBody } from './waypoints'

/**
 * Minimum distance between two samples of one genus (its colony range), in metres, by the `Genus`
 * symbol of `ScanOrganic`. From community data, written from memory: NOT checked in game yet.
 * The symbols of the first 12 are seen in real journals; Electricae, Fonticulua and Tubus are not.
 */
export const GENUS_SPACING: Record<string, number> = {
  '$Codex_Ent_Aleoids_Genus_Name;': 150,
  '$Codex_Ent_Bacterial_Genus_Name;': 500,
  '$Codex_Ent_Cactoid_Genus_Name;': 300,
  '$Codex_Ent_Clypeus_Genus_Name;': 150,
  '$Codex_Ent_Conchas_Genus_Name;': 150,
  '$Codex_Ent_Fumerolas_Genus_Name;': 100,
  '$Codex_Ent_Fungoids_Genus_Name;': 300,
  '$Codex_Ent_Osseus_Genus_Name;': 800,
  '$Codex_Ent_Recepta_Genus_Name;': 150,
  '$Codex_Ent_Shrubs_Genus_Name;': 150,
  '$Codex_Ent_Stratum_Genus_Name;': 500,
  '$Codex_Ent_Tussocks_Genus_Name;': 200,
  '$Codex_Ent_Electricae_Genus_Name;': 1000,
  '$Codex_Ent_Fonticulus_Genus_Name;': 500,
  '$Codex_Ent_Tubus_Genus_Name;': 800
}

export interface Spacing {
  /** The genus's minimum distance; undefined for a genus not in the table. */
  min?: number
  /** Distance and compass bearing from you to each earlier sample the app saw, in order. */
  samples: { distance: number; bearing: number }[]
  nearest: number
  /** You're at least the minimum distance from every earlier sample. */
  clear?: boolean
}

/** How far you are from the earlier samples of the scan in progress; undefined when that can't be told. */
export function spacing(b: BioScan | undefined, st: LiveStatus | undefined): Spacing | undefined {
  if (!b || b.analysed || b.samples >= 3 || !b.points?.length || !st || st.latitude == null || st.longitude == null || !st.planetRadius) return undefined
  if (b.body && st.bodyName && !sameBody(b.body, st.bodyName)) return undefined
  const { latitude: lat, longitude: lon, planetRadius: r } = st
  const samples = b.points.map((p) => ({ distance: distance(lat, lon, p.lat, p.lon, r), bearing: bearing(lat, lon, p.lat, p.lon) }))
  const nearest = Math.min(...samples.map((x) => x.distance))
  const min = b.genusId ? GENUS_SPACING[b.genusId] : undefined
  return { min, samples, nearest, clear: min != null ? nearest >= min : undefined }
}

/** "Move 151 m more", "Far enough for sample 3", or the distance alone when the genus's minimum isn't known. */
export function spacingVerdict(sp: Spacing, b: BioScan): string {
  if (sp.min == null) return `Nearest sample ${formatDistance(sp.nearest)} away`
  return sp.clear ? `Far enough for sample ${Math.min(3, b.samples + 1)}` : `Move ${formatDistance(sp.min - sp.nearest)} more`
}

/** Species not analysed yet on a body; undefined when the signal count isn't known. */
export function speciesLeft(bio: BodyBio): number | undefined {
  return bio.signals != null ? Math.max(0, bio.signals - bio.analysed.length) : undefined
}

/** Genera mapped on a body that have no analysed species yet. */
export const generaLeft = (bio: BodyBio) => (bio.genera ?? []).filter((g) => !bio.analysed.some((x) => x.genusId === g.id))
