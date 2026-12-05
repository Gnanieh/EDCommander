// URL checks for the main process. Pure (no Electron imports), so they're unit-tested.
//
// Why they matter: the preload exposes window.ed (save quests, choose a folder, install an
// update) to whatever page a window shows. If a window ever navigated to a web page, that page
// would get the same bridge. So windows only ever show the app's own page, IPC only answers the
// app's own page, and links go to the user's browser only for the sites the app links to.

import { pathToFileURL } from 'node:url'

/** Sites the app links out to: Inara and Spansh lookups, and its own GitHub releases page. */
const EXTERNAL_HOSTS = new Set(['inara.cz', 'spansh.co.uk', 'github.com'])

/**
 * True if the URL is the app's own renderer page: the dev server origin in development,
 * or the bundled index.html file in a build. Hash routes (#fleet, #overlay) are allowed.
 */
export function isAppUrl(url: string, devUrl: string | undefined, rendererFile: string): boolean {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return false
  }
  if (devUrl) {
    try {
      return u.origin === new URL(devUrl).origin
    } catch {
      return false
    }
  }
  const own = pathToFileURL(rendererFile)
  return u.protocol === 'file:' && decodeURIComponent(u.pathname).toLowerCase() === decodeURIComponent(own.pathname).toLowerCase()
}

/** True if the URL may be handed to the user's browser: https, a known host, no credentials. */
export function isExternalAllowed(url: string): boolean {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return false
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return false
  const host = u.hostname.toLowerCase().replace(/^www\./, '')
  return EXTERNAL_HOSTS.has(host)
}
