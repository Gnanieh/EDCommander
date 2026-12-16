# Almanac-Core: where it beats what the app has

Status: items 1 (ship planner), 2 (engineering recipes) and 3 (names) built on 16 December 2026; the rest wait for a decision. Checked on 16 December 2026 against `@elite-dangerous-almanac/core` 0.2.20 (npm, 17 November 2026) and the app's data tables at 0.17.0.

The ship planner will use [Almanac-Core](https://github.com/Elite-Dangerous-Almanac/Almanac-Core) (decided 16 December 2026). This review checks each of its areas against what ED Commander has now, to see where else it's worth using.

## How it was checked

- Each app table in `src/shared/data/` was compared, entry by entry, with Almanac's.
- Both were checked against your own 40 journals: every `EngineerCraft` recipe, and every material, commodity, micro resource, ship, blueprint and experimental the journals name.
- Where the two disagree and the journals don't say, [EDEngineer's recipe file](https://github.com/msarilar/EDEngineer) settled it.

## Summary

| Area | App now | Almanac | Better |
| --- | --- | --- | --- |
| Experimental recipes | 87, from coriolis-data | 86 | **Almanac**: the app has 10 wrong recipes, and Material trader pins count them |
| Blueprint recipes | 80 | 110 | **Almanac**: same recipes for the 79 both have, plus 31 more |
| Which engineer offers what | `engineers.json`, from coriolis-data | not in Almanac | **App**: keep it |
| Commodities | 270, no rares | 412, with a rare flag | **Almanac** |
| Micro resources | 197 | 226 | **Almanac** |
| Materials | 140 (3 added by hand) | 146 | **Almanac**, slightly |
| Ship names | 49 | 49 | Tie (style only: "Cobra MkIII" against "Cobra Mk III") |
| Module names | 1,218 | 1,210 | **App** for names, because it keeps old modules that older journals still name |
| Ship and module stats, build maths | none | full | **Almanac** (the planner) |
| Live jump range | `MaxJumpRange` from the last `Loadout` only | jump-range functions | **Almanac** |
| Odyssey suits and weapons | none | suits, weapons, upgrade and mod costs | **Almanac** (roadmap item 8) |
| Permit-locked systems | none | 54 systems, 28 regions | **Almanac**, small add |
| Galactic region | none | region lookup from coordinates | **Almanac**, optional |
| Exobiology colony ranges | `exobio.ts`, from memory, unchecked | none | Neither. Almanac doesn't help here |
| Ship pictures | none | SVG schematics and illustrations | **Almanac** schematics; illustrations are too big |

## Findings

### Experimental recipes: the app has 10 wrong

Some experimentals share a name across module types but cost different materials on each. For example, Thermo Block on a shield generator costs something different from Thermo Block on a shield booster. coriolis-data, where the app's table comes from, often gives one module's recipe to the other. The Material trader pins use these recipes, so a pinned experimental counts the wrong materials today.

| Experimental (symbol) | App | Almanac | EDEngineer |
| --- | --- | --- | --- |
| Thermo Block, shield generator (`special_shield_thermic`) | Anomalous Bulk Scan Data 5, Conductive Ceramics 3, Heat Vanes 3 (the booster's) | Worn Shield Emitters 5, Flawed Focus Crystals 3, Heat Vanes 1 | same as Almanac |
| Force Block, shield generator (`special_shield_kinetic`) | Flawed Focus Crystals **5** | Flawed Focus Crystals 3 | same as Almanac |
| Double Braced, shield generator (`special_shield_toughened`) | Mechanical Scrap 5, Compact Composites 5, Vanadium 3 (the weapons') | Worn Shield Emitters 5, Flawed Focus Crystals 3, Configurable Components 1 | same as Almanac |
| Fast Charge (`special_shield_regenerative`) | Compound Shielding **3** | Compound Shielding 1 | same as Almanac |
| Thermal Vent (`special_thermal_vent`) | Conductive **Components** 3 | Conductive **Polymers** 3 | same as Almanac |
| Screening Shell (`special_screening_shell`) | Niobium **2** | Niobium 3 | same as Almanac |
| Drag Munition (`special_drag_munitions`) | Molybdenum **5** | Molybdenum 2 | same as Almanac |
| Stripped Down, weapons (`special_weapon_lightweight`) | Carbon **3** | Carbon 5 | same as Almanac |
| Layered Plating, armour (`special_armour_explosive`) | Niobium **3** | Niobium 1 | same as Almanac |
| Reflective Plating, hull reinforcement (`special_hullreinforcement_thermic`) | the armour's recipe | Heat Conduction Wiring 5, Heat Dispersion Plate 3, Proto Light Alloys 1, Zinc 4 | same as Almanac |
| Dazzle Shell (`special_blinding_shell`) | Mechanical Scrap 5, Manganese 4, Hybrid Capacitors 5 | the same plus **Mechanical Components 5** | same as the app |

Almanac matches EDEngineer on 10 of 11. Dazzle Shell is the open one: check it in game. EDEngineer's file dates from March 2024, so Almanac may have a newer reading.

The 4 experimentals in your journals (`special_fsd_heavy`, `special_auto_loader` and two distributor ones) match in both tables.

Symbols only in the app: `special_ion_disruptor`, `special_mass_lock_munition`, `special_penetrator_payload`, `special_plasma_slug_pa`. Only in Almanac: `special_choke_canister`, `special_plasma_slug`, `special_super_penetrator`. Check which of these the journal actually writes before switching.

### Blueprint recipes: the same, plus 31 more

All 196 blueprint crafts in your journals match both tables. The 79 blueprints both have give the same recipes. Almanac adds 31 that the app doesn't know, among them the Operations pre-engineered and Merc-Coin blueprints, `MC_Overcharged`, `FuelScoop_Efficiency`, `MiningLaser_LongRange` and the Support Focused distributors. The app shows those with a guessed name and can't pin them. Only the app has `CargoRack_IncreasedCapacity`.

Almanac has **no engineer data**: nothing says which engineer offers which blueprint up to which grade. `engineers.json` from coriolis-data stays.

### Names

- **Commodities:** the app has no rare commodities. Almanac has all 142, with a `rare` flag. Your journals have one already: Xihe Biomorphic Companions. Today the app falls back to the journal's own name, so it shows, but a rare flag could also mark rares in cargo.
- **Micro resources:** Almanac has 29 more, almost all Powerplay goods and data (Power Classified Data, Power Research Data and others). The app added one of them by hand (`powerspyware`).
- **Materials:** Almanac has 6 more: Thargoid abrasion materials 1 to 3, Thargoid shutdown and interdiction data, and `unknowncorechip`. It also has the 3 caustic materials the app adds by hand. Four Guardian names differ ("Blueprint Segment" against "Blueprint Fragment", and "Guardian Sentinel Wreckage Components" against "Guardian Wreckage Components"). Your journals have none of them, so check in game.
- **Modules:** Almanac leaves out modules the game no longer sells: non-SCO size-8 frame shift drives, the old discovery scanners, and some free hangar variants. Older journals still name those, so the app's FDevIDs table should stay as the fallback for module names.

### Calculations the app could use beyond the planner

- **Live jump range:** Almanac's `singleJumpRange` and `fuelPerJump`, fed by the current `Loadout` and the fuel and cargo in `Status.json`, give the jump range right now, not just the maximum the last `Loadout` reported.
- **Figures on every fleet ship page:** the planner's maths (shields, armour, speed, power) can show on each ship page in Fleet, so you don't need to open the planner to see a ship's figures.

### Odyssey equipment

Almanac has 4 suits, 11 handheld weapons, 31 modifications, the grade upgrade costs, the modification costs, and a parser for the journal's `SuitLoadout`. That's all the data the roadmap's **Odyssey engineering pins** item needs. Without it, that item would need its own data build.

### Galaxy data

- **Permit locks** (about 2 KB): 54 permit-locked systems and 28 locked regions. The app could warn when a route or the next jump target needs a permit you don't hold.
- **Galactic region** (about 53 KB compressed): the codex region for any coordinates, for the HUD or the Map ("Inner Orion Spur").
- Not needed now: nebulae, procedural system names, system addresses, body physics and the galaxy-map marker icons. No current feature uses them.
- **Exobiology:** Almanac has no genus colony ranges, so `GENUS_SPACING` in `exobio.ts` stays as it is, still unchecked in game.

### Ship pictures

Every hull has four SVGs:

| File | All 49 hulls | Use |
| --- | --- | --- |
| `schematic-top.svg`, `schematic-bottom.svg` | 9.1 MB (about 3.2 MB compressed) | Planner: each hardpoint is tagged with its journal slot (`data-journal-slot="MediumHardpoint1"`), so pointing at a slot can light it up on the ship. Also good on Fleet cards. |
| `gunsight.svg` | 0.2 MB | Not needed |
| `illustration.svg` | 56 MB | Too big. It would grow the 112 to 123 MB installer by a lot. |

They're Frontier's ship models redrawn, under the same Frontier media-usage terms as the data.

## Size

Bundled with Rolldown and minified:

| Area | Minified | Compressed |
| --- | --- | --- |
| `ships` (everything) | 924 KB | 112 KB |
| `materials` | 30 KB | 8 KB |
| `commodities` | 31 KB | 8 KB |
| `equipment` | 24 KB | 6 KB |
| `astro/permit-locks` | 4 KB | 2 KB |
| `astro/codex-region-lookup` | 213 KB | 53 KB |

The installer is 112 MB (portable) and 123 MB (setup) today, so none of these matter. The npm package itself unpacks to 72 MB, but 66 MB of that is pictures, which the app only gets if it imports them. It has no dependencies of its own.

## How to use it

Two ways, for two kinds of use:

1. **Tables (names, recipes): read Almanac at build time.** `npm run data` reads the installed package instead of fetching FDevIDs and coriolis-data, and writes the same JSON files the app reads now. The views don't change. When Almanac is upgraded, the JSON diff shows every changed name and recipe for review. Upgrades before 1.0 can rename things, so this keeps that churn in one script.
2. **Calculations (planner, jump range): import at run time** through one adapter file (`src/shared/shipbuild.ts`), so only that file knows Almanac's types.

Keep FDevIDs for ship and module names, because it lists old modules. Keep coriolis-data for `engineers.json`.

## Proposal, in order

1. **Ship planner** (decided).
2. **Engineering recipes from Almanac:** blueprints and experimentals. This fixes the 10 wrong experimental recipes in Material trader pins and adds 31 blueprints. It's a small change: `build-data.mjs` and a JSON diff. Worth doing first, because it's a bug fix.
   - *Done for experimentals:* `npm run data` keeps coriolis-data's list of experimentals and which modules take them, and takes each recipe from Almanac where Almanac has the symbol. That changes the 10 above and Dazzle Shell (Almanac's reading, from Inara; still to check in game). The 4 symbols only coriolis-data has carry the same recipe as Almanac's matching effect, so they stay.
   - *Done for blueprints:* the 30 blueprints coriolis-data lacks come from Almanac, with their Merc Coin per roll. `MC_Overcharged` stays out: Almanac says the game writes `Weapon_Overcharged` for multi-cannons too. Almanac has seen no journal spelling for the Operations ids yet, so a fitted module may not match them by name. Hardened Surface Fragments (`tg_abrasion03`), which Anti-Guardian Zone Resistance needs, joins the materials table.
3. **Names from Almanac:** commodities (with the rare flag), micro resources, materials. This removes the hand-kept extras in `build-data.mjs`.
   - *Done:* `npm run data` keeps FDevIDs' names and fills in what FDevIDs lacks from Almanac: 142 rare goods (flagged `rare`, and marked in cargo), 29 micro resources and 5 materials. The hand-kept extras are gone. The only disagreements are the 4 Guardian names above; FDevIDs' "Segment" and "Guardian Sentinel Wreckage Components" stay until a journal shows the game's own text.
4. **Live jump range** on the HUD, and figures on each Fleet ship page: comes almost free once the planner's adapter exists.
5. **Odyssey engineering pins** (roadmap item 8): built on Almanac's equipment data.
6. Optional: permit-lock warnings, galactic region on the HUD.

Not proposed: localised names (the app is English only), ship illustrations (size), nebulae and procedural naming (no feature needs them).

## Licence

Almanac's code is MIT. The game data in it is Frontier's, under Frontier's non-commercial media-usage terms, like the data the app uses now. Some values come from EDSY under CC BY-NC 4.0, and some sources state no licence. ED Commander is free, so this fits. The app needs to:

- ship Almanac's `THIRD_PARTY_NOTICES.md` next to the app's own licence files (as `extraFiles` in `package.json`, like the font licences)
- say in the README that the app's MIT licence covers its code, not the game data it bundles
- add Almanac to the README's credits
