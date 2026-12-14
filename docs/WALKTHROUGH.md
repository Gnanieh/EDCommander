# ED Commander 0.13.0: quick walkthrough

## 1. First start

- The app reads your journal folder: `%USERPROFILE%\Saved Games\Frontier Developments\Elite Dangerous`. To use a different folder, click **Change folder** in the footer.
- The first start reads every journal and saves the result in `replay-cache.json`. Later starts read only the journals written since then.
- While the game runs, the panel updates live from the journal and from `Status.json`, `Cargo.json`, `ShipLocker.json`, `Backpack.json` and `NavRoute.json`.

## 2. The tabs, left to right

1. **Live HUD**: your ship, system, station, fuel, cargo, legal state, jump range and plotted route. It also has session totals, an event log and the **Unbanked** panel: vouchers, bonds, exploration data and organic samples, shown against your rebuy.
2. **Missions**: active missions sorted by time left. Missions for your current system are marked. If you're in a wing, it lists your wingmates. Sub-tab **Personal quests** is covered in section 3.
3. **Stations**: every station you have docked at. The current or last one is shown first, then a filterable table with 15 per page. There are links to Inara and Spansh.
4. **Map**: a map of the systems you have visited. Drag to pan and scroll to zoom. You can search, filter by scanned, mapped or landed, and click a system to list its bodies.
5. **Route**: import a Spansh CSV, or paste a results table copied from EDGalaxy.net. Rows tick themselves off when you analyse the species, scan the body or arrive in the system. **Copy system** copies the next target.
6. **Waypoints** (new in 0.13): saved spots on planet surfaces. Paste coordinates from a guide, click **Use my position**, or press `Ctrl+Shift+W` to mark where you are. A compass gives the distance and bearing in the ship, the SRV and on foot.
7. **Ranks**: pilot and navy ranks with progress, superpower reputation and Powerplay.
8. **Fleet**: every ship you own, with a search for modules across ships. Click a ship to see its full loadout and the engineering on each module.
9. **Engineers**: unlock status, grade and progress to the next grade.
10. **Inventory**: materials against their caps, cargo, ship locker and stored modules. **Material trader** shows the trader grid and lets you pin blueprints. It adds up what you need, what you're missing and the best trade for each shortfall.
11. **Career**: earnings by activity, logbook totals and your most visited systems.

## 3. Personal quests (Missions → Personal quests)

1. Pick a template, for example *Outfit a ship*, *Engineer my ship* or *Rank up*.
2. Copy the prompt. It includes your ranks, ships, engineering and materials, but not your commander name or account ID.
3. Paste it into any AI assistant, then paste the reply back and import it.
4. Steps tick themselves off when your journals show they are done. Click a quest to open its checklist.

## 4. In-game overlay

| Shortcut | Does |
| --- | --- |
| `Ctrl+Shift+O` | Show or hide the overlay |
| `Ctrl+Shift+M` | Unlock the overlay to move, resize and fade it |
| `Ctrl+Shift+W` | Mark a waypoint where you are and follow it |

- The overlay shows system, fuel, cargo, next jump, next route target, the mission that expires first, the unbanked total and the waypoint compass.
- It is click-through. It works only in borderless or windowed mode, not exclusive fullscreen.

## 5. Updates and privacy

- The installed version updates itself from GitHub Releases. After an update, a popup lists what changed. **Update notes** in the footer shows the full changelog.
- The app makes no other web requests. It stores its own files in `%APPDATA%\ed-commander`.

See the [README](../README.md) for full details on each feature.
