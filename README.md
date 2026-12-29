# ED Commander

A desktop companion for Elite Dangerous. It reads the journal files the game writes on your PC and turns them into a live, navigable commander panel: HUD, ranks, fleet loadouts, a ship planner, engineers, inventory and career stats.

It works offline. It needs no account or key, and everything it shows comes from the files in your journal folder. The only thing it fetches is its own updates: the app checks GitHub Releases at start-up, every 6 hours and when you click **Check for updates** (see [Updates](#updates)).

## What it shows

| View | What's in it |
| --- | --- |
| **Live HUD** | Current ship, system and station facts, fuel, cargo, legal state, jump range, plotted route, this session's totals, what you're carrying unbanked, and an event log |
| **Ranks** (under Career) | Pilot and navy ranks with progress, superpower reputation, Powerplay pledge and merits |
| **Fleet** (under Ships) | Every ship you own with jump range, cargo, rebuy and location, and a module search across ships. Each ship has a full loadout page with engineering per module, and a **Plan a refit** button |
| **Planner** (under Ships) | Plan a build from one of your ships or a new hull, and see its cost, rebuy, power, mass, jump range, shields, armour and speed as you fit modules (see below) |
| **Unbanked** (on the HUD) | Bounty vouchers and combat bonds by faction, unsold exploration data (systems, bodies, first discoveries) and analysed organic samples, against your current rebuy. All of it is lost if the ship is destroyed. Exploration value is estimated from your own average payout per system, because the journal gives no value per body. Organic samples are priced from what Vista Genomics last paid you for that species |
| **Exobiology** (on the HUD) | In a system with biological signals, each body with how many species are left and its genera, green once analysed. While you sample, the count of 3 and how far you are from your earlier samples against the genus's minimum distance (see below) |
| **Missions** | Active missions sorted by time left, with reward and destination, and the ones whose destination is your current system marked. In a wing, it names your wingmates and notes that missions they share with you can't be listed: the game only writes those to the journal of the wingmate who took them. **Personal quests** turn an AI assistant's advice into a goal tracker (see below) |
| **Stations** | Every station you've docked at, newest first: the current or last one with its services, faction, economy and largest pad, then a filterable table, 15 to a page, with dock counts and dates. Each station and system links to Inara and Spansh for market, outfitting and shipyard lookups |
| **Colonisation** (under Stations) | Each construction site you supply: progress, the goods still needed, your cargo against them and the trips left (see below) |
| **Map** | A top-down map of every system you've visited. Drag to pan, scroll to zoom, find a system by name, and filter to the systems where you scanned, mapped or landed on a body. Click a system to list your own bodies there with type and distance, marked mapped, landed, first discovered, terraformable or landable. Nav beacon data and belt clusters are left out, and selling data or dying doesn't remove anything |
| **Route** (under Map) | A route you imported from Spansh or EDGalaxy, with the next target and rows that tick themselves off from your journals (see below) |
| **Waypoints** (under Map) | Spots on a planet's surface, with a compass that points you to the one you follow, in the app and on the overlay (see below) |
| **Engineers** (under Ships) | Unlock status, grade and progress to the next grade for each engineer. Click a ship engineer to plan a run: the module types they engineer, their blueprints and grades, materials and experimentals (see below) |
| **Inventory** | Materials by type and grade against their caps, cargo (rare goods marked), ship locker (Odyssey goods, assets, consumables, data) and stored modules. **Material trader** shows the trader grid with your counts and pinned engineering blueprints (see below) |
| **Career** | A net worth timeline: your total assets and credits on each day you played, as the game wrote them at login, with the change since the first day. Hover a point for its figures. Then earnings by activity, logbook totals and your most visited systems. **Sessions** keeps every play session with what it earned and what you did (see below) |

While the game is running, the panel updates live as the game writes to the journal, `Status.json`, `Cargo.json`, `ShipLocker.json`, `Backpack.json` and `NavRoute.json`.

### In-game overlay

A compact HUD can float over the game: system, fuel, cargo, legal state, the next jump on your route (scoopable stars marked), the next target of your Spansh route, the mission that expires soonest, your unbanked total when you have one, what you mined this session, a compass to the waypoint you follow, and your exobiology samples: the count of 3 and whether you're far enough for the next one, or the species left on the body you're near. It's click-through, so it never takes the mouse or focus from the game.

| Shortcut | Does |
| --- | --- |
| `Ctrl+Shift+O` | Show or hide the overlay |
| `Ctrl+Shift+M` | Unlock it to move, resize and fade it; press again to lock it in place |
| `Ctrl+Shift+W` | Mark a waypoint where you are and follow it (see [Surface waypoints](#surface-waypoints-and-compass)) |

The **Show overlay** and **Move overlay** buttons in the panel do the same. If another program already uses a shortcut, the app falls back to `Ctrl+Alt+Shift+O` / `M` / `W`; hover the buttons to see which one is active. Position, size, opacity and layout are remembered.

**Layout**, next to **Move overlay**, picks which blocks the overlay shows and in what order: tick a block to show it, and move it with **Up** and **Down**. The overlay changes at once. Presets set the whole list in one click:

| Preset | Shows |
| --- | --- |
| **Default** | Warnings, compass, fuel, cargo, mining, legal state, next jump, route, mission, sample, bio, unbanked |
| **Exploring** | Warnings, compass, fuel, next jump, route, sample, bio, unbanked |
| **Combat** | Warnings, fuel, legal state, mission, unbanked |
| **Mining** | Warnings, cargo, mining, fuel, mission, legal state |

The popup names the preset your list matches, or says **Custom**. The system name always stays at the top, and a block with nothing to show (no route, no samples, nothing unbanked, nothing mined) stays hidden.

The overlay works when the game runs in **borderless** or **windowed** mode. Nothing can draw over exclusive fullscreen.

### Windows notifications

While the game is running, the app can tell you, with a Windows notification:

- **Mission about to expire:** an active mission has 30 minutes or less left. Each mission warns once; several at the same time come as one notification.
- **Low fuel:** the game's own low-fuel warning for the ship you fly (under 25% of the main tank), with what's left. It warns again only after the tank was above 25%.
- **Quest step done:** your journals meet a step of a [personal quest](#personal-quests).

Click a notification to open its tab. **Notifications** at the bottom of the window turns each kind on or off and sends a test. They're all on to start with. None show while the game isn't running, nor for what the app reads from older journals at start-up. If none appear, check that Windows allows notifications from ED Commander and that *Do not disturb* is off: Windows can turn it on by itself while you play a game.

The portable exe doesn't show notifications: Windows needs a Start menu shortcut for them, and the portable exe has no fixed place for one to point to.

## Personal quests

Under **Missions → Personal quests** you can plan a goal with any AI assistant and track it in the app:

1. Pick a template and fill in what it asks for: *Outfit a ship* (pick one of your ships and a role such as combat, AX, exploration, mining or trading; its current fit goes into the prompt), *Engineer my ship*, *Unlock engineers*, *Rank up*, *Earn credits*, *Get a new ship*, *Supply a build* (pick one of your colonisation builds) or *My own goal*.
2. Copy the prompt. The app writes in your ranks, ships and their engineering, engineers and materials from your journals. It leaves out your commander name and account ID.
3. Paste it into Claude, ChatGPT or any other assistant, then paste the whole reply back and import it.

The reply ends in a JSON block the app reads into a checklist. A step can list several needs: materials, engineer grades, ranks, credits, ships or cargo. Each need gets its own progress bar, and the step ticks itself off once your journals show all of them met, so one step can hold every material for a blueprint. A ticked step stays ticked when you later spend those materials at an engineer, even if the app was on another view at the time. Steps without needs you tick by hand. If the app can't match a need (for example a misspelt material), that step is ticked by hand too and the import tells you why. The prompt asks the assistant not to ask questions first, to name a station only when it is sure and otherwise say what to search for on Inara or Spansh, and to say when its game knowledge may be out of date. The app still makes no API calls: you do the copying. Quests are saved in `quests.json` next to the app's settings.

Your quests are listed in a table, 6 to a page, under **Active**, **Completed** and **All** tabs, with a progress bar and the next step for each. You can filter by template and sort by newest, most progress or least progress. Click a quest to open its checklist in a popup; close it with Close, Esc or a click outside it.

## Spansh and EDGalaxy routes

Plot any route on [Spansh](https://spansh.co.uk) (exobiology, neutron, road to riches, fleet carrier and the rest), choose **Download as CSV**, then use **Import Spansh CSV** on **Map → Route**. The tab shows the next target with a **Copy system** button for the galaxy map search, the targets and systems left, the value left when the route has a value column, and every column of the CSV in a table, 25 to a page. The overlay shows the next target too.

Rows tick themselves off from your journals. The CSV's columns decide how:

| Route has | A row is done when | For example |
| --- | --- | --- |
| Body Name and Landmark Subtype | that species is analysed on that body | Exobiology |
| Body Name | that body is scanned | Road to riches |
| neither | you arrive in that system after the import (the first row also when you're already there) | Neutron, fleet carrier |

From [EDGalaxy.net](https://edgalaxy.net), select a results table (System, Dist., Jumps, Bodies), copy it, then use **Paste EDGalaxy table** on **Map → Route**. Each body listed becomes a row, named after its system (`Body  B 3` in `Synuefe VT-F b44-2` is `Synuefe VT-F b44-2 B 3`), with its distance to arrival, the leg's distance and jumps, and it ticks when that body is scanned. A table with no bodies becomes a system route. **Import Spansh CSV** also opens an EDGalaxy page you saved as `.html`.

Scans count even if you made them before the import: the import reads all your journals again, which takes as long as the app's first start. Species are matched by their English names. You can tick or untick a row by hand, and then the journal leaves it alone. A new import replaces the route. The app makes no call to Spansh or EDGalaxy: it only reads the file you pick or the table you copied. The route is saved in `route.json` next to the app's settings.

## Surface waypoints and compass

The **Waypoints** tab (under **Map**) keeps spots on planets: your ship, a settlement, a crashed ship from a guide, a colony you want to come back to. Follow one and a compass points to it, with the distance and the compass bearing, on the tab and on the overlay.

- **Add one** with a name, the body and its coordinates. Paste them the way guides write them (`-12.3456, 45.6789`, `Lat: 12.5 Lon: -170.25`, `12.5 S, 33.1 W`); the form shows how it read them. The body defaults to the one you're near, and **Use my position** fills in where you are.
- **Mark here** (or `Ctrl+Shift+W` in game) adds a waypoint where you stand and follows it, so you can walk or drive off and find your way back.
- **The arrow** points to the waypoint from where you face: straight up means ahead. It works in the ship, the SRV and on foot. Within 50 m it turns into a dot and says you're there. Without a heading from the game it points to the bearing with north up.

Positions come from `Status.json`, which the game writes whenever you're near a planet: latitude, longitude, heading, altitude, the body's name and its radius. Away from a planet, or on another body, the compass says so. While you follow a waypoint the app reads that file every 150 ms instead of every 500, so the arrow keeps up as you turn. Waypoints are saved in `waypoints.json` next to the app's settings.

## Exobiology helper

The HUD's **Exobiology** panel shows up in any system with biological signals, and while you sample.

- **Bodies:** each body with bio signals, nearest first, with the species left (`FSSBodySignals`) and its genera once you've mapped it (`SAASignalsFound`). A genus turns green when you've analysed a species of it there. The body you're near is marked.
- **Samples:** the species you're sampling and how many of the 3 samples you have. Log is the first, the next two samples are 2 and 3, and the game analyses it after that. The game sometimes writes the analysis later, even after you've left the system; the app gives it to the body you sampled.
- **Distance:** each sample's position comes from `Status.json`, so the panel shows how far you are from your earlier samples and in which direction. It says **Move 150 m more** until you're at the genus's minimum distance from all of them, then **Far enough for sample 3**. The overlay shows the same.

Positions are only known for samples taken while the app runs: the journal doesn't record where a sample was taken. The minimum distances (for example Bacterium and Stratum 500 m, Frutexa 150 m, Osseus 800 m) come from community data and haven't been checked in game yet. A genus without one shows the distance only.

## Ship planner

**Ships → Planner** plans a build before you fly to a shipyard. Start from one of your ships (**Plan a refit** on its page, or pick it on the Planner) or from a new hull as the shipyard sells it. Click **Change** on a slot to see what fits there: each module type the slot takes, and for each size and rating its price and what it does to mass, spare power and jump range. A module you already own says where it is: in storage, or on another ship.

The figures change as you fit:

- list price, rebuy, and what you still have to spend
- maximum, full-tank and laden jump range, and the range on a full tank
- shields and armour, with their resistances
- top and boost speed, unladen and laden, and the engine capacitor
- mass, cargo, passengers and fuel
- power draw against the power plant, per priority group, with hardpoints retracted and deployed

Set a module's priority, or switch it off, to see which groups lose power. A build from one of your ships keeps its real engineering, and lists the slots you changed with what each figure gained or lost. The hull drawings above the slots light up the hardpoint or utility mount you point at, and clicking one on the drawing changes it.

**To spend** counts modules on the ship and in storage as free, and the hull as free when you refit a ship of the same type. Prices are list prices: some stations sell for less, so the game's value for a ship can differ. A Federal or Imperial hull says which navy rank it needs. Engineering on modules you fit isn't planned yet; they go in unengineered. Saved builds are kept in `builds.json` next to the app's settings.

The ship and module data, the drawings and the sums come from [Almanac-Core](https://github.com/Elite-Dangerous-Almanac/Almanac-Core). Its jump range, mass, cargo and fuel figures match the game's own for every ship in the test journals.

## Engineer planner

**Ships → Engineers** lists all 25 ship engineers, also the ones your journals don't name yet. Click a name to see the module types that engineer works on, each with the highest grade they offer. Click a module type to see its blueprints: the materials for one roll at each grade, with what you hold, and the experimental effects for that module type. The popup says whether the engineer is unlocked and up to which grade you can roll with them now. Odyssey engineers are listed, but suit and weapon engineering isn't in the planner. The Operations blueprints are in the Material trader's pin list only (see below).

**Pin** adds the blueprint at the highest grade the engineer offers, with an experimental if you pick one, to the pins in the Material trader (below). Which engineer offers what comes from [coriolis-data](https://github.com/EDCD/coriolis-data), the same source as the blueprint recipes, and isn't checked in game. Experimental recipes come from [Almanac-Core](https://github.com/Elite-Dangerous-Almanac/Almanac-Core), because coriolis-data gives some experimentals another module's recipe.

## Colonisation tracker

The **Colonisation** tab (under **Stations**) follows each construction site you supply. Dock at a site and it shows up.

- **Progress:** how far the build is, the tonnes still needed out of the total, and when the app last read the site.
- **Goods:** each commodity the site asks for, with how much is needed, delivered and left, how much you carry, and how much you delivered yourself. The goods with the most left come first. Goods with nothing left are marked done.
- **Trips left:** the tonnes left divided by the cargo capacity of the ship you fly now, rounded up. The load in your hold counts as one of them.
- **Finished builds:** complete and failed sites, listed below the active ones.

The game writes a report on the site (`ColonisationConstructionDepot`) every 15 seconds while you're docked there, and a `ColonisationContribution` event when you deliver. Between visits, the app adds your own deliveries. Deliveries by other commanders show after your next visit. To find where to buy a commodity, use Inara or Spansh: the tab links to the site's system on both.

**Missions → Personal quests → Supply a build** writes a prompt with what the build still needs and your cargo capacity. It asks the AI assistant for one step per trip and which station economies sell each good.

The app reads these events in the shapes the community schemas give ([jixxed/ed-journal-schemas](https://github.com/jixxed/ed-journal-schemas), [kayahr/ed-journal](https://github.com/kayahr/ed-journal)). They aren't checked against real journals yet. If a figure looks wrong, please report it with the journal lines.

## Session log

**Career → Sessions** keeps a record of every play session in your journals, so it starts with your history on the first run.

- **The card** shows the last session, or any one you click in the table: credits by source (bounties, combat bonds, missions, exploration data, organic data and trade profit), time played, jumps, distance, bodies scanned and mapped, species analysed and missions, and what you mined (see below).
- **The table** lists every session, newest first, 15 to a page, with its length and what it earned.

A session runs from login to quitting the game, going back to the main menu, or the last event before a crash. The journal gives your balance only when you log in, so a session's closing balance shows after your next login. The session you're in shows on the HUD, where organic data sales now have their own figure. Up to 500 sessions are kept.

## Mining session

Once you refine something, the app keeps count for that session:

- **On the overlay:** the **Mining** block shows tonnes, tonnes per hour and limpets used, for example "32 t · 31.6 t/h · 7 limpets". If you saved your own overlay layout, tick it in **Layout**.
- **On the Live HUD:** **This session** shows the tonnes mined.
- **In Career → Sessions:** a session with mining has a panel with the tonnes and worth of each commodity, the total worth, the mining time and the limpets used.

Time and limpets count from dropping into a planetary ring to the last tonne refined there, so travel between rings and a visit where you refine nothing are left out. Worth uses the price you last sold each commodity for, so older sessions are revalued when you sell at a new price. A commodity you've never sold says "no price yet" and isn't in the total.

## Material trader and pinned blueprints

**Inventory → Material trader** lays out raw, manufactured and encoded materials like the in-game material trader: a row per category, a column per grade, and your count against the cap in each cell. It works anywhere, so you can plan a trade before you fly to a trader. Click a material to see what you hold that trades into it, the rate, and how many you can get. Guardian and Thargoid materials aren't on the grid, because traders don't take them.

Pin the blueprints you plan to roll. Pick a blueprint (grouped by module), a target grade, and optionally a fitted engineered module from your fleet and an experimental effect. A module that already has that blueprint starts from its current grade and quality; any other module starts from scratch. The table sums all pins: each material needed for the next grade and to the target, what you hold, what's missing, and the best trade for it. The best trade covers the shortfall with the smallest share of a material you can spare, and never offers material your pins need. The grid marks every pinned material with what you hold against what the pins need.

The blueprint list also has 30 recipes from Almanac-Core that coriolis-data lacks: the Operations recipes, most of them for one Mercenary module (named with its size, such as *Extended (5E)*), and Anti-Guardian Zone Resistance. A Mercenary module is sold at grade 1, so its recipe starts at grade 2. Most of these recipes also charge Merc Coins per roll. The table says how many your pins need, against the balance the game wrote at your last login. These blueprints aren't tied to an engineer, so the Engineer planner doesn't list them.

Two figures are estimates. Rolls assume full engineer reputation, where grade N takes N rolls. The trade rates are 6 to 1 for one grade up, 1 to 3 for one grade down, and 6 times the cost across categories of the same type, rounded up to whole trades. Pins are saved in `pins.json` next to the app's settings.

## Tips

**Tips** collects farming methods and general advice from the Frontier forums, the Elite Dangerous wiki, the official update notes and recent guides. It has one tab per topic: credits, materials, on-foot materials, Guardian and Thargoid, exobiology, mining, trading, combat, ranks and reputation, engineers, ARX, and general tips. **Recent changes** lists the 2026 updates that changed older advice, and **Patched & nerfed** lists methods that no longer work as guides describe.

Each tip says how to do it, gives a rough rate where a source has one, links its sources and gives the date of the newest one. A **Current** tag means an official note or a source from the last 6 months backs it. **Check** means the sources are older, disagree, or a recent update may have changed it, so verify it in game. Rates are player claims, not measurements. The search box looks through every tab.

The tips are in `src/shared/data/tips.json`, so they can be edited without touching code. [docs/TIPS-DRAFT.md](docs/TIPS-DRAFT.md) keeps the research behind them.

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

The first start reads every journal, which takes a while with years of them. The app then saves what it has worked out in `replay-cache.json`, so later starts read only the journals written since. If an older journal changes, you pick another folder, or a new version of the app comes out, it reads them all again and saves a new cache. Deleting the file is safe: the next start rebuilds it.

## Privacy

ED Commander collects nothing about you. It has no server and no account to send anything to.

- **On your PC:** it reads your journal folder and writes seven files of its own in `%APPDATA%\ed-commander`: `settings.json` (journal folder, window and overlay position, overlay layout, update setting, which notifications you turned off, the last version whose notes you closed, the update you chose Later on), `quests.json` (your personal quests), `route.json` (the Spansh or EDGalaxy route you imported, with its ticks), `pins.json` (your pinned engineering blueprints), `waypoints.json` (your surface waypoints), `builds.json` (your saved ship builds) and `replay-cache.json` (what the app read from your journals, so it starts faster).
- **Update check:** at start-up, every 6 hours and when you click **Check for updates**, the app asks GitHub for the latest release and its notes. GitHub sees your IP address and the app version, as with any download, and [GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) applies. To turn the check off, see [Updates](#updates).
- **Personal quests:** the prompt goes only where you paste it. It holds your ranks, ships, engineering, engineers and materials, but not your commander name or account ID. The AI assistant you paste it into handles it under its own terms.
- **Links:** Inara, Spansh and GitHub links, and the sources linked from Tips, open in your browser, where those sites' own policies apply.
- **Removing your data:** uninstalling keeps `%APPDATA%\ed-commander`, so a reinstall keeps your settings, quests, route, pins, waypoints and builds. Delete that folder to remove them.

## Development

| Command | What it does |
| --- | --- |
| `npm run dev` | App with hot reload |
| `npm test` | Engine tests (Vitest) |
| `npm run typecheck` | TypeScript checks for main/preload/shared/tests and the renderer |
| `npm run build` | Production build to `out/` |
| `npm run dist` | Installer and portable exe to `dist/` |
| `npm run release -- <patch\|minor\|major>` | Checks, version bump, changelog and installer in one go (see below) |
| `npm run icon` | Re-render `resources/icon.ico` and `icon.png` from `resources/icon.svg` |
| `npm run data` | Refresh the ship, module, material, commodity and micro resource name tables from [EDCD/FDevIDs](https://github.com/EDCD/FDevIDs), the engineering recipes from [EDCD/coriolis-data](https://github.com/EDCD/coriolis-data), and from the installed Almanac-Core package the experimental recipes, the blueprints coriolis-data lacks, the names FDevIDs lacks and the rare-goods flag. It prints each recipe that Almanac-Core changes or adds, and each name where the two disagree (FDevIDs' name stays) |

To have the tests also replay your own journal folder end to end:

```powershell
$env:ED_JOURNAL_DIR = "$env:USERPROFILE\Saved Games\Frontier Developments\Elite Dangerous"; npm test
```

### Releasing

Every finished change gets a line under **Unreleased** in the [changelog](#changelog) below. When it's time to ship:

```powershell
npm run release -- minor
```

Use `patch` for fixes and small changes, `minor` for new features, `major` for breaking changes. The script:

1. stops if **Unreleased** is empty
2. runs typecheck and tests (set `$env:ED_JOURNAL_DIR` first to include the real-journal replay)
3. bumps the version in `package.json` and `package-lock.json`
4. moves the **Unreleased** lines under a new `### <version> (<date>)` heading
5. clears `dist/` and builds the installer and portable exe for the new version

It doesn't commit or tag; review the diff and commit it yourself.

The changelog lines are also the app's update notes: the build bundles the README, and step 4 runs before step 5, so each release shows its own lines. Write them for players.

To publish the release, tag the commit and push the tag. The [Release workflow](.github/workflows/release.yml) then builds the installer on GitHub Actions and publishes it to GitHub Releases, with the `latest.yml` file the auto-updater reads:

```powershell
git tag v0.6.0
```

```powershell
git push origin main v0.6.0
```

The workflow stops if the tag doesn't match the version in `package.json`.

### Updates

The installed app looks for a newer release on GitHub at start-up and every 6 hours. It downloads it in the background, then the footer shows **Restart to update**; if you don't click it, the update installs when you next quit. The portable exe can't replace itself, so it shows **vX available** instead, linking to the release page. The running version is shown in the footer.

When a new version is ready to install (or, for the portable exe, ready to download), a popup says so, with what's new in every release since yours. **Restart now** installs it; the portable popup has **Open release page**. **Later** closes it, and it doesn't open by itself again for that version, though the footer still shows it.

**Check for updates** in the footer checks right away. It says **Up to date** when you have the newest version, or **Couldn't check** when GitHub can't be reached. When it finds one, the popup opens at once, even for a version you chose Later on, and the installed app shows the download's progress there.

The first time the app opens after an update, a popup shows what changed: every version since the one you had, newest first. Close it (Got it, Close, Esc or a click outside) and it doesn't come back for that version. **Update notes** in the footer shows the whole changelog any time. A fresh install skips the popup.

Updates come from the public [releases page](https://github.com/Gnanieh/EDCommander/releases). If the automatic check fails (offline, GitHub down) it does so quietly and nothing changes. To turn the automatic check off, add `"checkForUpdates": false` to `%APPDATA%\ed-commander\settings.json`; **Check for updates** still works.

A dev build can't update. To try the footer and the popup anyway, set `ED_UPDATE_DEMO` to `installed`, `portable` or `latest` (nothing new) before `npm run dev`: it fakes a check that finds v9.9.9.

### How it fits together

- **`src/main/journal/reducer.ts`** is a pure state machine: `applyEvent(state, event)` folds journal events into one `CommanderState`. It has no Electron or file-system imports, so it's easy to test and reuse.
- **`src/main/journal/service.ts`** replays every `Journal.*.log` in order at start-up (from the replay cache when the older journals are unchanged), then tails the newest journal and polls the companion JSON files, pushing throttled snapshots to the window. When only your position in `Status.json` changed, it sends just the live status, so a compass can follow you without resending the whole state.
- **`src/preload`** exposes a small typed `window.ed` API. The renderer runs with context isolation and sandboxing on, and Node integration off. Windows can't navigate away from the app's page, IPC only answers that page, and links open in your browser only for Inara, Spansh, GitHub and the sites the Tips tab cites (`src/main/security.ts`). [SECURITY.md](SECURITY.md) has the full list and how to report a problem.
- **`src/renderer`** is a React app with one file per view under `views/`. The overlay is a second, transparent, click-through window showing the same page at `#overlay`, fed by the same journal reader.
- **Link-outs** to Inara and Spansh (`src/renderer/src/links.ts`) are plain search URLs that the main window opens in your browser. The app makes no web requests of its own.
- **`src/shared`** holds the state types, rank tables, Status.json flag decoding, the name lookups, the colonisation sums (`colony.ts`: goods left and trips left), the waypoint maths (`waypoints.ts`: great-circle distance and bearing on the body's radius), the exobiology sample spacing (`exobio.ts`), the notification rules (`notify.ts`, shown by the main process), the mining sums (`mining.ts`), the Tips text (`tips.ts`, reading `data/tips.json`) and the ship planner's link to Almanac-Core (`shipbuild.ts`, the only file that imports it; the Planner tab loads it on first open, so the overlay doesn't carry it). `builds.ts` checks saved builds, so the main process never loads Almanac-Core.
- **Motion** is CSS only (no animation library), in `styles.css`: entrances ease out over 200 ms, bars glide between values, buttons dip to 97% while pressed, table pages stagger in 30 ms a row, and a confirmation pulses once. Only `transform` and `opacity` animate, and Windows' *Show animations* setting (reduced motion) turns movement off.

Stack: Electron, electron-vite, React, TypeScript (strict), Vitest. Fonts (Rajdhani, Saira) are bundled so the UI looks right offline.

## Roadmap

In rough order. Where an item needs journal events the app doesn't read yet, it names them.

**Next**

1. **Fleet carrier panel:** tritium, jump countdown, balance and upkeep, from `CarrierStats`, `CarrierJumpRequest` and `CarrierFinance`, and a notification when a carrier jump is done.

**Then**

2. **Inara and EDSM sync**, with API keys kept in the OS keychain, sending the events read since the last sync.

**Later**

3. **Odyssey engineering pins:** suit and weapon upgrades in Material trader pins, counted against your locker.
4. **Journal search:** find when you were last in a system, or where you sold something, filtered by event type.

Searches for where to buy something (market, outfitting, shipyard) stay on Inara and Spansh; the Stations view and the HUD link to them instead of rebuilding them. The ship planner plans a build; it doesn't search where to buy it.

## Changelog

### Unreleased

_Nothing yet._

### 0.21.0 (2026-12-29)

- **Mining session:** the overlay's new **Mining** block shows the tonnes you refined this session, tonnes per hour and limpets used. **Career → Sessions** shows what each mining session gave: tonnes and worth per commodity, time and limpets. The **Live HUD** shows the tonnes mined this session. If you saved your own overlay layout, tick **Mining** in **Layout** to see it.

### 0.20.0 (2026-12-29)

- **Windows notifications** while you play: a mission with 30 minutes or less left, low fuel, and a personal quest step done. Click one to open its tab. **Notifications** at the bottom of the window turns each kind on or off and sends a test. They need the installed version: the portable exe doesn't show them.

### 0.19.1 (2026-12-29)

- Fixed the plotted route on the **Live HUD** and the overlay's **Next jump** going back to the start of the route when you restart the app part-way.
- Fixed an imported system route on the **Route** tab staying stuck on the system you started from, and ticking both rows at once when it visits a system twice.
- Fixed your ship moving with you when you take a taxi or dropship. **Fleet** now shows it where you left it.
- Fixed ships in **Fleet** that stayed "In transit" after they arrived, or showed "In transit to ?".
- Fixed an exobiology route ticking the wrong body, or none, when the analysis finished after you left the body.
- Fixed MS and Herbig Ae/Be stars being marked as scoopable on the **Live HUD** and the overlay.
- Fixed the main window opening off-screen when the monitor it was on is no longer connected.

### 0.19.0 (2026-12-20)

- **Layout**, next to **Move overlay**, picks which blocks the in-game overlay shows and in what order, with **Exploring**, **Combat** and **Mining** presets. The overlay changes at once. Until you pick a layout, it looks as before.
- **Career → Overview** starts with a net worth timeline: a chart of your total assets and credits on each day you played, built from your journals, with how much your total assets changed since the first day. Hover a point to see that day's figures.

### 0.18.0 (2026-12-16)

- Names for what EDCD's tables don't list yet, from Almanac-Core: all 142 rare goods, 29 Powerplay and Operations goods and data, and 5 Thargoid materials. Cargo marks rare goods **Rare**. Where the two sources name something differently (4 Guardian materials), the name stays as it was.
- 30 more blueprints to pin in the Material trader, from Almanac-Core: the Operations recipes for Mercenary modules, Fuel Scoop's Scoop Rate Enhanced, the lasers' Plasma Conversion, and Anti-Guardian Zone Resistance. Pins say how many Merc Coins they need, against your balance at your last login. Blueprints without a hand-kept name now use the table's name, so some read as in game: *Lightweight*, *Ammo Capacity*, *Expanded Capture Arc*, *Expanded Probe Scanning Radius*.
- Fixed 11 experimental recipes in the Engineer planner and the Material trader pins, so pins count the right materials. Examples: Thermo Block, Force Block, Double Braced and Fast Charge on a shield generator; Reflective Plating on a hull reinforcement; Thermal Vent; Drag Munitions. The recipes now come from Almanac-Core.
- Ship planner, under the new **Ships** tab: plan a refit of one of your ships or a build on a new hull, and see its cost, rebuy, power per priority, mass, jump range, shields, armour and speed as you fit modules. Modules you own count as free, builds can be saved, and the hull drawing lights up the slot you point at. Each ship page has a **Plan a refit** button.
- **Engineers** is now **Ships**, with **Fleet**, **Planner** and **Engineers** under it. Old links still open the right page.

### 0.17.0 (2026-12-14)

- Fewer tabs along the top: **Ranks** is now under **Career**, **Route** and **Waypoints** under **Map**, **Fleet** under **Engineers**, and **Colonisation** under **Stations**, each as a tab of its own there. Old links still open the right page.

### 0.16.0 (2026-12-14)

- **Tips** tab: farming methods and general advice, with a tab per topic, a search box, a status tag on each tip (Current or Check), its sources and the date they were last confirmed. **Recent changes** covers the 2026 updates up to Law & Disorder, and **Patched & nerfed** lists methods that no longer work.
- Route tab: **Paste EDGalaxy table** imports a results table copied from EDGalaxy.net (or a saved page): one row per listed body, ticked when you scan it.
- **Check for updates** in the footer: checks GitHub right away and says **Up to date**, or opens the update popup when there's a new version.
- Update popup: when a new version is ready to install, a popup says so with what's new in each release since yours, and **Restart now** or **Later**. The portable exe's popup links to the release page. Later keeps it from opening again for that version.

### 0.15.0 (2026-12-12)

- Session log: **Career → Sessions** lists every play session from your journals, newest first, with its length, what it earned and what you did. Click one to see its credits by source, jumps, distance, bodies scanned and mapped, species analysed and missions. A session ends when you quit, go back to the main menu or the game crashes.
- The HUD's **This session** panel shows organic data sales on their own, apart from exploration data.

### 0.14.0 (2026-12-12)

- Exobiology on the HUD: in a system with biological signals, each body shows the species left and its genera, green once analysed. While you sample, the HUD and the overlay count your 3 samples and say how far you are from the earlier ones against the genus's minimum distance, then **Far enough** when you can take the next. An analysis the game writes after you've left the system still counts for the body you sampled.
- Engineer planner: click a ship engineer in **Engineers** to see the module types they engineer with their highest grade, then each blueprint's materials per grade (with what you hold) and the experimental effects. **Pin** adds a blueprint to the Material trader pins. All 25 ship engineers are listed, also the ones your journals don't name yet.
- Colonisation tab: each construction site you supply, with its progress, the goods still needed, your cargo against them and the trips left in the ship you fly. It reads `ColonisationConstructionDepot` and `ColonisationContribution` in the shapes the community schemas give; they aren't checked against real journals yet. A new personal quest template, **Supply a build**, plans the buying and the trips for one build.

### 0.13.0 (2026-12-10)

- Waypoints tab: save spots on a planet's surface (paste coordinates from a guide, use your position, or mark where you stand with `Ctrl+Shift+W`) and follow one with a compass, in the app and on the overlay. It shows distance, bearing and which way to turn, in the ship, the SRV and on foot. While you follow one, the app reads `Status.json` every 150 ms and sends only your position, not the whole state.
- Update notes: the first time the app opens after an update, a popup lists what changed since the version you had. **Update notes** in the footer shows the full changelog any time.

### 0.12.0 (2026-12-10)

- Faster start-up: the app saves the state it reads from your journals in `replay-cache.json` and, on the next start, reads only the journals written since. An older journal that changed, another folder or a new app version makes it read them all again. Importing a Spansh route still reads every journal, so earlier scans tick their rows.
- Game data refreshed from EDCD. Caustic Shard, Corrosive Mechanisms and Caustic Crystal (Thargoid Titan materials) and Power Tracker Malware (Powerplay data) now show with their names and grades; EDCD doesn't list them yet, so the build script adds them until it does.

### 0.11.0 (2026-12-09)

- Personal quests: clicking a quest opens its checklist in a popup instead of a panel beside the table, so the table uses the full width. No quest opens until you click one.
- Map tab: an interactive map of the systems you've visited, with filters for scanned, mapped and landed, and a list of your own bodies per system. It replaces the fixed map on the Career tab.
- Route tab: import any Spansh route from its CSV download. It shows the next target with a copy button, and rows tick themselves off from your journals (organic analyses, body scans or arrivals). The overlay shows the next target.
- Inventory → Material trader: the in-game trader grid with your counts, usable away from a trader, with the trades into each material. Pin engineering blueprints to see the materials you hold and lack for the next grade and the target grade, summed across pins, with the best trade for each shortfall.

### 0.10.1 (2026-12-06)

- Personal quests: a step whose needs were met stays ticked after you spend the materials, instead of unticking and sending "Next" back to it. Need rows in the quest card no longer wrap: each shows its name and figure on one line above a full-width bar, and the Auto chip moved to the step's title line.

### 0.10.0 (2026-12-06)

- Personal quests: a step can now have several needs, each with its own bar, and ticks itself off when all are met, so one step can gather every material for a blueprint. The prompt now tells the assistant not to ask questions first, to name stations only when sure, to use exact material names (including ones you have none of) and to flag game knowledge that may be out of date. Material targets above the grade cap are lowered to the cap, so they can be met. Quests saved before this still load.

### 0.9.1 (2026-12-06)

- Licence: the repository has an MIT `LICENSE` file, and the installer and portable exe ship it with the Rajdhani and Saira font licences. A new Privacy section says what the app stores and sends, and how to remove your data.

### 0.9.0 (2026-12-05)

- The repository is public, with bug report and feature request forms under Issues. The release workflow now publishes one release per tag, with the changelog as its notes.
- Security: windows can't be navigated away from the app's own page, IPC only answers that page, links open in the browser only for Inara, Spansh and GitHub, unneeded permissions (camera, location, notifications…) are refused, the content security policy is stricter, and Electron fuses turn off run-as-Node and debugging flags and check the app's files against the exe. Release actions are pinned to exact commits. See SECURITY.md.
- Motion: views and table pages ease in, progress bars glide to new values, buttons and tabs dip slightly when pressed, a picked quest's steps settle in after its panel, and Copied or a step count going up pulses once. All of it is off when Windows' animations are turned off.

### 0.8.0 (2026-12-04)

- Personal quests: quests are now a paged table (6 a page) with Active, Completed and All tabs, a template filter and sorting by date or progress. Clicking one opens its checklist beside the table.

### 0.7.0 (2026-12-04)

- Personal quests: new *Outfit a ship* template. Pick any ship you own and a role (combat, AX, exploration, exobiology, mining, trading, passengers and more), add notes such as a budget, and the prompt carries that ship's current fit.

### 0.6.1 (2026-12-04)

- Missions shows who's in your wing and explains why missions a wingmate shares with you don't appear (the game never writes them to your journal). Joining and leaving a wing shows in the HUD event log.

### 0.6.0 (2026-12-04)

- Self-update from GitHub Releases: the installed app downloads new versions in the background and offers a restart; the portable exe links to the new release. A GitHub Actions workflow builds and publishes a release when a version tag is pushed. The footer shows the running version.

### 0.5.0 (2026-12-04)

- Personal quests under Missions: pick a template, copy a prompt that carries your commander's ranks, ships, engineering and materials into any AI assistant, and import its reply as a goal tracker. Steps about materials, engineers, ranks, credits, ships or cargo tick themselves off from your journals.

### 0.4.0 (2026-12-03)

- Unbanked panel on the HUD: bounty vouchers, combat bonds, unsold exploration data and organic samples against your rebuy, plus a line on the overlay. A ship loss logs what was lost.

### 0.3.1 (2026-12-03)

- Stations: the table of earlier stations shows 15 at a time, with Newer and Older buttons.

### 0.3.0 (2026-12-03)

- Stations view: history of every station you've docked at, with services, dock counts and Inara/Spansh links for each station and system; the HUD location panel links the current system too

### 0.2.0 (2026-12-03)

- Missions view: active missions sorted by time left, with reward and destination, and missions for your current system marked
- In-game HUD overlay: click-through, always on top, with shortcuts to show, move, resize and fade it
- App icon, and an installer that lets you choose the folder and adds Start menu and desktop shortcuts
- Smaller package: React and fonts are bundled once instead of also being copied as modules
- Build tools patched: `npm audit` reports no vulnerabilities
- `npm run release` pipeline: checks, version bump, changelog and installer in one command

### 0.1.0 (2026-12-02)

- First version: live HUD, ranks, fleet and loadouts, engineers, inventory and career views, read from your local journals
- `npm install` downloads the Electron runtime, so `npm run dev` works on a fresh clone

## Licence

[MIT](LICENSE), © 2026 Sigvidas Pijus Krinickas.

The app also contains:

- the Rajdhani and Saira fonts, under the SIL Open Font License 1.1
- React, electron-updater and their dependencies, under their own permissive licences
- Electron and Chromium
- ship, module, material and commodity names from [EDCD/FDevIDs](https://github.com/EDCD/FDevIDs), and engineering blueprint recipes from [EDCD/coriolis-data](https://github.com/EDCD/coriolis-data); this game data is Frontier's, used under Frontier's terms
- [Almanac-Core](https://github.com/Elite-Dangerous-Almanac/Almanac-Core) for the ship planner, the experimental recipes, 30 blueprints, and the names of rare goods, Powerplay goods and Thargoid materials: its code under the MIT licence, and ship and module data and hull drawings that are Frontier's, with parts derived from [EDSY](https://github.com/taleden/EDSY) under CC BY-NC 4.0. Its `THIRD_PARTY_NOTICES.md` lists every source and its terms

The MIT licence above covers this app's own code. It doesn't cover the game data and drawings the app contains, which stay under the terms listed here, some of them non-commercial.

The licence texts sit next to `ED Commander.exe` in the install folder: `LICENSE.txt`, `LICENSE.rajdhani.txt`, `LICENSE.saira.txt`, `LICENSE.almanac.txt`, `THIRD_PARTY_NOTICES.almanac.md`, `LICENSE.electron.txt` and `LICENSES.chromium.html`. The dependencies' licences are inside `resources\app.asar`.

Elite Dangerous is a trademark of Frontier Developments plc. This project is not affiliated with or endorsed by Frontier Developments.
