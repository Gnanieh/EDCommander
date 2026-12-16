# Ship planner: first draft

Status: plan agreed on 16 December 2026. Version 1 built on 16 December 2026, not released yet. Two differences from the plan below:

- **Boost** shows the engine capacitor (size and recharge) and boost speed, not whether the distributor can boost and how often: Almanac-Core has no boost energy per hull.
- **Capacity** has no limpet count: limpets share the cargo hold.

A build planner in the style of Coriolis and EDSY: pick a hull, fit modules slot by slot, and see the cost, power, mass, jump range, shields, armour and speed change as you go. It runs offline from bundled data, like the rest of the app.

## Decisions

Agreed on 16 December 2026:

1. **Where:** the Engineers tab becomes **Ships**, with sub-tabs Fleet, Planner and Engineers.
2. **Version 1 has every figure:** cost, rebuy, power, mass, jump range, capacity, boost, shields, armour and speed, not just the first four.
3. **Roadmap:** first in *Next*, before overlay layouts and the fleet carrier panel.
4. **Missing hulls:** hand-kept stats for the Lynx Highliner and Anaconda Mk II. Almanac-Core (decision 5) already has both, so the hand-kept table isn't needed.
5. **Data source: Almanac-Core** (option A below). Where else the app can use it is in [ALMANAC-CORE-REVIEW.md](ALMANAC-CORE-REVIEW.md).

## What it adds over Coriolis and EDSY

Those sites start from a blank hull. ED Commander already knows your ships, so the planner can start from what you have:

- **Start from a fleet ship.** Its `Loadout` gives every module, and the real engineered values (`Engineering.Modifiers`), not a guessed roll.
- **Use your storage.** Modules from `StoredModules` are marked *In storage* and cost nothing to fit. The to-do list says where each one is.
- **Check your ranks.** Hulls that need a navy rank (Federal Dropship, Federal Assault Ship, Federal Corvette, Imperial Clipper, Imperial Cutter and others) say whether you can buy them yet.
- **Turn a build into a to-do list.** What to buy, what to take out of storage, what to sell, and one button that pins the planned blueprints in the Material trader, which already counts materials against your inventory.
- **Later: what's for sale here.** The station you're docked at, with its own prices, from `Outfitting.json` and `Shipyard.json`.

## Where it lives

The **Ships** tab replaces Engineers:

| Sub-tab | Link | Was |
| --- | --- | --- |
| Fleet (opens first) | `#ships` | `#engineers-fleet`, `#fleet` |
| Planner | `#ships-planner` | new |
| Engineers | `#ships-engineers` | `#engineers` |

Old links keep working through the `MOVED` table in `App.tsx`, as they did when 0.17.0 regrouped the tabs. Ship pages stay at `#ship-<id>`; their breadcrumb points at `#ships`. Each ship page gets a **Plan a refit** button that opens the planner with that ship loaded.

Saved builds go in `userData/builds.json`, read and written by the main process over IPC, the same way as `pins.json` and `waypoints.json`.

## Data

The data ships inside the app, so there are no web requests at runtime and the README's privacy promise stays true.

### Option A (chosen): Almanac-Core

[Elite-Dangerous-Almanac/Almanac-Core](https://github.com/Elite-Dangerous-Almanac/Almanac-Core) is a TypeScript library (npm `@elite-dangerous-almanac/core`) of static Elite Dangerous data and calculations. Checked on 16 December 2026: repository updated 13 December 2026, npm release 0.2.20 from 17 November 2026.

Its `ships` area has hulls, modules, loadouts, SLEF, engineering, jump range, power, shields, armour and weapon figures. It has 50 hulls, including the Lynx Highliner and Anaconda Mk II. Its data joins FDevIDs, coriolis-data, EDSY's tables and in-game readings. Its formulas are ports of Coriolis's (power budget, thruster curves, shield strength, armour, resistance stacking) and EDSY's (jump range, heat), each recorded with its source and pinned revision.

For:

- Every figure version 1 needs, already written and tested against fixtures, so the work is the planner itself, not the maths.
- Current: newer hulls and modules (Mk II SCO drives, the large planetary vehicle hangar) are in.
- SLEF import and export are part of it, which version 3 needs.

Against:

- **Pre-1.0.** Its README says breaking changes are very likely before 1.0. Mitigation: pin an exact version, wrap it in one adapter file (`src/shared/shipbuild.ts`) so the views never touch its types, and upgrade by hand with the tests.
- **Data terms.** MIT covers its code. The game data is Frontier's, under Frontier's non-commercial media-usage terms, as with the data the app uses now. Some values are taken from EDSY and credited under **CC BY-NC 4.0**, and some sources state no licence. ED Commander is free, so non-commercial terms fit, but the app must ship the library's `THIRD_PARTY_NOTICES.md`. The README must also say that the app's MIT licence doesn't cover this data.
- **Size.** Measured on 16 December 2026: the whole `ships` area bundles to 924 KB minified (112 KB compressed), against a 112 to 123 MB installer. The npm package unpacks to 72 MB, but 66 MB of that is ship pictures, which the app only gets if it imports them.

**Ship schematics:** Almanac has a top and a bottom SVG schematic of every hull, 9.1 MB for all of them (about 3.2 MB compressed). Each hardpoint is tagged with its journal slot (`data-journal-slot="MediumHardpoint1"`), so the planner can light up a hardpoint on the ship when you point at its slot. The 56 MB of illustrations are left out.

### Option B (not chosen): coriolis-data and our own maths

[EDCD/coriolis-data](https://github.com/EDCD/coriolis-data), which `npm run data` already reads for blueprints. Checked on 16 December 2026, last updated 24 April 2026.

- `npm run data` writes `hulls.json` and `outfit.json`, trimmed and keyed by the journal's symbols, so a `Loadout` maps straight onto them. An unknown symbol stops the build.
- Every formula is written and tested here: power, mass, jump range, shields, armour, speed.
- It has 46 hulls. The Lynx Highliner and Anaconda Mk II get hand-kept stats, as decided, read from the game's shipyard and outfitting screens and from your own `Loadout` events. EDSY has them, but its repository has no licence, so its tables can be used to cross-check figures, not copied in.

For: no new dependency, no new data terms. Against: much more code, and data that trails game updates.

## Version 1: every figure

**Builder**

- Pick a hull (stock loadout), or start from a ship in your fleet.
- Slots grouped as in Fleet: Hardpoints, Utility, Core, Optional, Military, beside the hull's schematic. Pointing at a hardpoint slot lights it up on the ship.
- Click a slot to open a picker that lists only modules that fit:
  - size no bigger than the slot; core slots take only their own module type
  - restricted slots (military, planetary approach suite) take only the modules they allow
  - one-per-ship modules (shield generator, fuel scoop, refinery, fighter hangar and others; list to confirm against the game)
- Each row in the picker shows what fitting it changes: cost, mass, power, jump range. Rows say *In storage* or *Fitted on <ship>* when you already own one.
- Bulkheads picker, power priority (1 to 5) and on/off per module, as in game.
- Modules loaded from a fleet ship keep their real engineered values, so its figures match the game.

**Figures**

| Figure | How |
| --- | --- |
| Cost | Hull plus modules. *To spend*: modules not already on the ship or in storage. |
| Rebuy | 5% of total value, checked against the `Loadout`'s `Rebuy`. |
| Power | Output against draw, with bars per priority, hardpoints retracted and deployed (as in game). Warns when over. |
| Mass | Hull plus modules, unladen, and laden with full fuel and cargo. |
| Jump range | Unladen, laden, and with the fuel you carry, including a Guardian FSD Booster and SCO drives. |
| Capacity | Cargo, passengers, fuel, limpets. |
| Boost | Whether the distributor can boost, and how often. |
| Shields | Strength from the generator against hull mass, with boosters; resistances. |
| Armour | Hull strength from bulkheads and hull reinforcements; resistances. |
| Speed | Top speed and boost speed, unladen and laden. |

**Builds**

- Save, rename, copy and delete builds.
- Compare a build with the ship it came from: which slots change, and how each figure moves.

**Tests**

- Fit rules, power, mass and cost sums.
- Jump range and unladen mass checked against real `Loadout` events, whose `MaxJumpRange` and `UnladenMass` the game works out. This catches formula or data drift. It needs a few `Loadout` lines from your journals as fixtures: an engineered FSD, a Guardian FSD Booster, an SCO drive if you have one.

## Version 2: planned engineering and the to-do list

- **Planned engineering:** blueprint, grade and roll (0 to 100% of the range) and an experimental, offered only where the module type accepts them (`moduletypes.json` already has this). Shows which engineers offer it, from `engineers.json`.
- **To-do list:** buy, take out of storage (with the station), sell. **Pin all** sends the planned blueprints to the Material trader.

## Version 3: what's for sale here, and sharing

- Read `Outfitting.json` and `Shipyard.json` (written when you open those screens at a station) as new companion files in `service.ts`. The picker then marks what's for sale where you're docked, at that station's price.
- **Export:** copy a build as SLEF (EDCD's Ship Loadout Exchange Format, the `Loadout` shape that Inara, EDSY and Coriolis read), and open it in EDSY or Coriolis. That adds both sites to the link-out list in `security.ts` and to `SECURITY.md`. Check their import URL formats before building.
- **Import:** paste SLEF or a `Loadout` event.
- Two builds side by side.

## Not planned

- Weapon damage per second, heat over time, fighters and SRVs. (Almanac-Core has damage per second and heat, so these are cheap to add later if it's used.)
- Odyssey suits and weapons (that's the *Odyssey engineering pins* roadmap item).
- Prices away from the station you're docked at: they stay on Inara and Spansh link-outs.

## Changes elsewhere

- README: a *Ship planner* section, the tab rename, Almanac-Core in the credits, and a line saying the app's MIT licence covers its code, not the bundled game data.
- `package.json`: Almanac-Core pinned to an exact version, and its `THIRD_PARTY_NOTICES.md` shipped through `extraFiles`, like the font licences.
- One minor version per planner version, through the usual release pipeline.

## Risks

- **Data after a patch.** Either source can trail a game update. The planner shows the data date, and the `Loadout` tests catch drift.
- **Rules the data doesn't hold.** Some fit rules may not be in the data (one-per-ship modules, cabins on some ships). Check what the data has first, keep a short hand list for the rest, and test each rule.
- **Library churn.** Almanac-Core is before 1.0. Pin the exact version, keep its types inside `src/shared/shipbuild.ts`, and upgrade by hand with the tests.
