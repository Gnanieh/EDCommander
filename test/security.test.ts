import { describe, expect, it } from 'vitest'
import { isAppUrl, isExternalAllowed } from '../src/main/security'

const FILE = String.raw`C:\Program Files\ED Commander\resources\app.asar\out\renderer\index.html`
const OWN = 'file:///C:/Program%20Files/ED%20Commander/resources/app.asar/out/renderer/index.html'

describe('window and IPC URL checks', () => {
  it('accepts only the bundled page in a build, with any hash route', () => {
    expect(isAppUrl(OWN, undefined, FILE)).toBe(true)
    expect(isAppUrl(OWN + '#overlay', undefined, FILE)).toBe(true)
    expect(isAppUrl(OWN.replace('file:///C:', 'file:///c:'), undefined, FILE)).toBe(true) // drive letter case
    expect(isAppUrl('file:///C:/Users/x/Downloads/evil.html', undefined, FILE)).toBe(false)
    expect(isAppUrl('https://inara.cz/', undefined, FILE)).toBe(false)
    expect(isAppUrl('not a url', undefined, FILE)).toBe(false)
    expect(isAppUrl('', undefined, FILE)).toBe(false)
  })

  it('accepts only the dev server origin in development', () => {
    const dev = 'http://localhost:5173'
    expect(isAppUrl('http://localhost:5173/#fleet', dev, FILE)).toBe(true)
    expect(isAppUrl('http://localhost:5174/', dev, FILE)).toBe(false)
    expect(isAppUrl(OWN, dev, FILE)).toBe(false)
  })

  it('hands only https links to the sites the app links to over to the browser', () => {
    expect(isExternalAllowed('https://inara.cz/elite/station/?search=Ray%20Gateway')).toBe(true)
    expect(isExternalAllowed('https://spansh.co.uk/search/Sol')).toBe(true)
    expect(isExternalAllowed('https://github.com/Gnanieh/EDCommander/releases/latest')).toBe(true)
    expect(isExternalAllowed('https://www.inara.cz/')).toBe(true)
    expect(isExternalAllowed('https://forums.frontier.co.uk/threads/x.1/')).toBe(true) // a Tips source
    expect(isExternalAllowed('https://evil.forums.frontier.co.uk/')).toBe(false)
    expect(isExternalAllowed('http://inara.cz/')).toBe(false)
    expect(isExternalAllowed('https://inara.cz.evil.com/')).toBe(false)
    expect(isExternalAllowed('https://evil.com/?u=https://inara.cz')).toBe(false)
    expect(isExternalAllowed('https://user:pw@github.com/')).toBe(false)
    expect(isExternalAllowed('https://github.com:8443/')).toBe(false)
    expect(isExternalAllowed('file:///C:/Windows/System32/calc.exe')).toBe(false)
    expect(isExternalAllowed('ms-settings:privacy')).toBe(false)
    expect(isExternalAllowed('javascript:alert(1)')).toBe(false)
  })
})
