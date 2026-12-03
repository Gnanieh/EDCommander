// Plain search links to the sites that already do market, outfitting and system lookups.
// No API calls: the main window hands https links to the user's browser.

const q = (name: string) => encodeURIComponent(name.trim())

/** Inara's station search: a list of every station with that name. */
export const inaraStation = (name: string): string => `https://inara.cz/elite/station/?search=${q(name)}`

/** Inara's star system search: an exact match opens the system page. */
export const inaraSystem = (name: string): string => `https://inara.cz/elite/starsystem/?search=${q(name)}`

/** Spansh's search covers systems, stations and bodies in one list. */
export const spanshSearch = (name: string): string => `https://spansh.co.uk/search/${q(name)}`
