# ED Commander

A desktop companion for Elite Dangerous. It reads the journal files the game writes on your PC and turns them into a live, navigable commander panel: HUD, ranks, fleet loadouts, engineers, inventory and career stats.

v0.1 is fully offline. It makes no API calls and needs no account or key; everything comes from the files in your journal folder.

## What it shows

| View | What's in it |
| --- | --- |
| **Live HUD** | Current ship, system and station facts, fuel, cargo, legal state, jump range, plotted route, this session's totals and an event log |
| **Ranks** | Pilot and navy ranks with progress, superpower reputation, Powerplay pledge and merits |
| **Fleet** | Every ship you own with jump range, cargo, rebuy and location, and a module search across ships. Each ship has a full loadout page with engineering per module |
| **Missions** | Active missions sorted by time left, with reward and destination, and the ones whose destination is your current system marked |
| **Engineers** | Unlock status, grade and progress to the next grade for each engineer |
| **Inventory** | Materials by type and grade against their caps, cargo, ship locker (Odyssey goods, assets, consumables, data) and stored modules |
| **Career** | Earnings by activity, logbook totals and a top-down map of the systems you've visited |

While the game is running, the panel updates live as the game writes to the journal, `Status.json`, `Cargo.json`, `ShipLocker.json`, `Backpack.json` and `NavRoute.json`.

## Install and run

You need [Node.js](https://nodejs.org/) 22.12 or newer on Windows.

```powershell
npm install
```

```powershell
npm run dev
```

`npm install` also downloads the Electron runtime (via the `postinstall` script), so `npm run dev` works on a fresh clone.

To build `dist/ED-Commander-Setup-<version>.exe` (installer, lets you pick the folder, adds Start menu and desktop shortcuts) and `dist/ED-Commander-Portable-<version>.exe` (runs without installing):

```powershell
npm run dist
```

### Journal folder

By default the app reads from:

```
%USERPROFILE%\Saved Games\Frontier Developments\Elite Dangerous
```

If your journals live elsewhere, use **Change folder** at the bottom of any view. The choice is saved, along with the window size and position, in `%APPDATA%\ed-commander\settings.json`.

## Development

| Command | What it does |
| --- | --- |
| `npm run dev` | App with hot reload |
| `npm test` | Engine tests (Vitest) |
| `npm run typecheck` | TypeScript checks for main/preload/shared/tests and the renderer |
| `npm run build` | Production build to `out/` |
| `npm run dist` | Installer and portable exe to `dist/` |
| `npm run icon` | Re-render `resources/icon.ico` and `icon.png` from `resources/icon.svg` |
| `npm run data` | Refresh the ship, module, material and commodity name tables from [EDCD/FDevIDs](https://github.com/EDCD/FDevIDs) |

To have the tests also replay your own journal folder end to end:

```powershell
$env:ED_JOURNAL_DIR = "$env:USERPROFILE\Saved Games\Frontier Developments\Elite Dangerous"; npm test
```

### How it fits together

- **`src/main/journal/reducer.ts`** is a pure state machine: `applyEvent(state, event)` folds journal events into one `CommanderState`. It has no Electron or file-system imports, so it's easy to test and reuse.
- **`src/main/journal/service.ts`** replays every `Journal.*.log` in order at start-up, then tails the newest journal and polls the companion JSON files, pushing throttled snapshots to the window.
- **`src/preload`** exposes a small typed `window.ed` API. The renderer runs with context isolation and sandboxing on, and Node integration off.
- **`src/renderer`** is a React app with one file per view under `views/`.
- **`src/shared`** holds the state types, rank tables, Status.json flag decoding and the name lookups.

Stack: Electron, electron-vite, React, TypeScript (strict), Vitest. Fonts (Rajdhani, Saira) are bundled so the UI looks right offline.

## Roadmap

1. Stations: market, outfitting and shipyard for the docked station, visited-stations history, lookups via Spansh or EDSM
2. Inara and EDSM sync, with API keys kept in the OS keychain
3. Always-on-top, click-through HUD overlay
4. Cached replay state for fast start-up with years of journals

## Licence

MIT.

Elite Dangerous is a trademark of Frontier Developments plc. This project is not affiliated with or endorsed by Frontier Developments.
