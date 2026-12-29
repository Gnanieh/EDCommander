# Security

## Reporting a problem

Please don't open a public issue for a security problem. Use GitHub's private report instead: **Security → Report a vulnerability** on this repository. Say which version you're on (shown in the app's footer) and how to reproduce it.

Only the latest release gets fixes.

## What the app can and can't reach

ED Commander is a Windows desktop app with no server, accounts, database, payments or API keys. It:

- reads your Elite Dangerous journal folder (read-only) and writes seven files of its own in `%APPDATA%\ed-commander`: `settings.json`, `quests.json`, `route.json`, `pins.json`, `waypoints.json`, `builds.json` and `replay-cache.json` (README [Privacy](README.md#privacy) says what each holds)
- makes one kind of web request: the update check against this repository's GitHub Releases
- opens Inara, Spansh and GitHub links, and the sources the Tips tab cites, in your browser when you click them

## How it's hardened

| Area | What's done | Where |
| --- | --- | --- |
| Renderer isolation | `contextIsolation`, `sandbox` on, `nodeIntegration` off. The page reaches the main process only through the small `window.ed` bridge | `src/main/index.ts`, `src/preload/index.ts` |
| Navigation | Both windows stay on the app's own page: `will-navigate` and `will-redirect` to anything else are refused, and pop-ups are denied | `lockNavigation` in `src/main/index.ts` |
| IPC | Every handler checks the calling frame is the app's own page before answering, so a foreign page could never use the bridge even if one loaded | `handle` in `src/main/index.ts`, `src/main/security.ts` |
| Links | Only `https` links to inara.cz, spansh.co.uk, github.com and the Tips sources listed in `EXTERNAL_HOSTS` go to the browser. No other scheme (`file:`, `ms-settings:`, `javascript:`), host, port or credentials | `isExternalAllowed`, `test/security.test.ts` |
| Permissions | Camera, microphone, location, web notifications and the rest are refused. Only clipboard write (Copy prompt) is allowed. Windows notifications come from the main process, not the page | `setPermissionRequestHandler` |
| Content Security Policy | Scripts and connections from the app only, no plugins (`object-src 'none'`), no `<base>`, no form posts | `src/renderer/index.html` |
| Journal text | Journal values and imported AI replies are untrusted strings: rendered as text by React, never as HTML (no `dangerouslySetInnerHTML`). Saved quests, pins, builds and waypoints are re-checked and capped on every load and save, and the saved route on every load | `sanitizeQuests`, `sanitizePins`, `sanitizeBuilds`, `sanitizeWaypoints`, `sanitizeRoute` in `src/shared/` |
| Electron fuses | Run-as-Node, `NODE_OPTIONS` and `--inspect` are off. The app only loads from its `app.asar`, which is checked against a hash built into the exe | `build.electronFuses` in `package.json` |
| No CDN code | React and the fonts are bundled at build time; nothing loads from a third-party server at run time. No source maps ship | `electron.vite.config.ts` |
| Release pipeline | Actions pinned to commit SHAs. The tag must match `package.json`, typecheck and tests must pass, and the token's only write access is to releases | `.github/workflows/release.yml` |

## Not covered yet

- **Builds aren't code-signed.** Windows SmartScreen warns on first run, and electron-updater can't check a publisher signature. Updates are still checked against the SHA-512 in `latest.yml`, fetched over HTTPS from this repository's releases, so anyone able to push a release here could ship an update. The owner's GitHub account is the key: keep two-factor sign-in on. Code signing (for example Azure Trusted Signing) would close this.
- **`npm audit` flags glob** (moderate, GHSA-c6wh-w8c3-cv3g) inside electron-builder. It's build-time only and needs braces in the build path, so it doesn't reach the app. It goes away when electron-builder updates.

## Checked against a common web-app checklist

From the list "20 ways someone hacks your vibecoded app" (Dec 2026). Most items are about web servers and accounts, which this app doesn't have.

| # | Item | Here |
| --- | --- | --- |
| 1 | Next.js middleware bypass | Not used |
| 2 | `.git` folder served, secrets in history | Nothing is served. History was scanned for keys and tokens and rewritten to drop personal details before the repository went public; GitHub secret scanning and push protection are on |
| 3 | Public storage buckets | No cloud storage |
| 4 | Price from the browser | No payments |
| 5 | Credential stuffing | No accounts |
| 6 | Open database | No database. Local JSON files only |
| 7 | Third-party CDN scripts, made-up packages | Everything is bundled from npm; CSP blocks outside scripts. Dependencies are well-known packages |
| 8 | SMS pumping | No SMS |
| 9 | Prompt injection | Personal quests send a prompt you copy yourself and import the reply. The reply can't do anything: it's parsed as JSON, capped, rendered as text, and has no tools, links or HTML. The prompt leaves out your commander name and FID |
| 10 | Weak JWT secret | No tokens |
| 11 | Race conditions | No shared balances or limits |
| 12 | Account pre-hijacking | No accounts |
| 13 | Subdomain takeover | No domains |
| 14 | SSRF | No server. The only request is the update check to a fixed GitHub address |
| 15 | Path traversal | No paths come from input. The journal folder is picked in a system dialog; files are matched by `Journal.*.log` inside it |
| 16 | Reset poisoning | No emails |
| 17 | Source maps | None in the build |
| 18 | Clickjacking | No web pages to frame. The desktop equivalent, a foreign page inside the app's window, is blocked by the navigation lock |
| 19 | Open redirect | The desktop equivalent is `shell.openExternal` with an arbitrary URL. It now takes https links only to the hosts in `EXTERNAL_HOSTS`: Inara, Spansh, GitHub and the sources the Tips tab cites |
| 20 | User enumeration | No accounts |
