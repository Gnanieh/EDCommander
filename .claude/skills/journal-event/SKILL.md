---
name: journal-event
description: Use when adding or changing how ED Commander handles an Elite Dangerous journal event or companion file (src/main/journal/reducer.ts). Gets real samples of the event from the local journals first, then follows the reducer and test pattern.
argument-hint: "<EventName>"
---

# Journal event handling

Base the code on real journal lines, not on memory of the journal format.

## 1. Get real samples

Run this from the project root:

```powershell
node .claude/skills/journal-event/sample.mjs <Event> [samples]
```

- It reads every journal in `$env:ED_JOURNAL_DIR`, or else in the game's default folder. It prints the event count and date range, each top-level field with how many events have it and its types, and the newest sample of each common field set. Arrays are cut to 3 items.
- A field that fewer events have than the total is optional. Handle it when it is missing.
- It redacts your FID and commander name, other players' names and chat text (best effort). Use made-up values for these in tests.
- No events found: the event is not in these journals. Say so. Take the field names from Frontier's Player Journal manual, and mark them as not verified in your report and in a short code comment.
- Companion files (`Status.json`, `Cargo.json`, `ShipLocker.json`, `Backpack.json`, `NavRoute.json`): read the current file in the journal folder.

## 2. Where the code goes

- State: add it to `CommanderState` in `src/shared/types.ts`, and give it a start value in `createState()` in `reducer.ts`.
- Events: add a `case` to `switch (e.event)` in `applyEvent`. Use the helpers in `reducer.ts`: `str()` for strings, `feed(s, e, kind, text)` for the activity feed, `ship(s, id, type)` for ships and `addMaterial(...)` for materials.
- Companion files: `applyStatusFile`, `applyCargoFile`, `applyLockerFile`, `applyNavRouteFile`.
- Keep `reducer.ts` pure: no Electron, fs or other I/O imports. Code outside the app reuses it.
- Login snapshots, such as `Materials`, `Missions`, `StoredShips` and `Loadout`, are authoritative: replace the state, do not merge. Later events apply deltas.
- Each `LoadGame` starts a new session. Decide whether the new state resets there.
- The whole state goes to the renderer in every snapshot. Do not keep a list that grows without limit unless the feature needs it.
- Journal values are untrusted strings. The UI renders them only as text.

## 3. Test

- Add a test to `test/reducer.test.ts`. Build the events with `ev('<Event>', { ... })` from the real sample's fields. Use made-up values for redacted fields. Also test the event with its optional fields missing.
- Run `npm run typecheck` and `npm test`, then the real-journal replay:

  ```powershell
  $env:ED_JOURNAL_DIR = "$env:USERPROFILE\Saved Games\Frontier Developments\Elite Dangerous"; npm test
  ```

- In your report, say how many real events you checked the fields against, and which fields are not verified.
