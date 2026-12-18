---
name: finish
description: Close a finished ED Commander task. Reducer test, typecheck and tests, README docs and changelog line; on main, also npm run release.
disable-model-invocation: true
argument-hint: "[patch|minor|major]"
---

# Finish a task

The user typed `/finish`. That is the go for the steps below, and only for them. Ask before anything else, such as a commit, merge, tag or push. Do not change app code here: if a check fails, stop and report.

Bump level from the arguments: `$ARGUMENTS` (empty: decide in step 5).

## 1. See what changed

- Run `git branch --show-current` and `git status --short`.
- On a branch other than `main`: read `git diff main...HEAD` and the uncommitted changes.
- On `main`: read the uncommitted changes and the commits since the last `Release <version>` commit (`git log -1 --grep="^Release "`).
- If nothing changed, say so and stop.

## 2. Reducer test

- If the change adds or changes how `src/main/journal/reducer.ts` handles a journal event or a companion file, `test/reducer.test.ts` must test it. Use the `ev(...)` helper in that file.
- If the test is missing, add it. This is the only code change this skill makes.

## 3. Checks

- Run `npm run typecheck` and `npm test`.
- If the change touches `src/main/journal/` and the default journal folder exists, also run the real-journal replay:

  ```powershell
  $env:ED_JOURNAL_DIR = "$env:USERPROFILE\Saved Games\Frontier Developments\Elite Dangerous"; npm test
  ```

- If a check fails, stop. Report the failure and its likely cause.

## 4. README

The changelog lines become the GitHub release notes and the app's update popup. Write them for players.

- Under `## Changelog` → `### Unreleased`, add one line for each change a player can see. Replace `_Nothing yet._` if it is there.
- Match the lines below it: say what the player sees and where, with UI names in bold (for example **Career → Sessions**). No file names or code. A fix starts with "Fixed".
- Do not add a line that is already there. A branch may have added it before the merge.
- If no player can see the change (tests, tooling, refactor), add no line and say so.
- Feature docs: if the change adds or changes a feature, update its `##` section. Put a section for a new feature before `## Install and run`.
- `## Privacy`: update it if the change alters what the app stores in `%APPDATA%\ed-commander` (the file count too) or sends anywhere.
- A new bundled font or asset whose licence must ship with it needs an entry in `build.extraFiles` in `package.json`. If it is missing, report it.

## 5. Release (only on `main`)

- On any other branch, stop here. The version bump and `dist/` happen on `main` after the merge, so parallel branches do not conflict on the version.
- On `main`, if `### Unreleased` has no lines, stop: there is nothing to release.
- Bump level: use the one from the arguments at the top if it is `patch`, `minor` or `major`. If not, propose one from the Unreleased lines (patch = fix or small change, minor = new feature, major = breaking change), ask the user and wait.
- Run `npm run release -- <level>`. If step 3 used `ED_JOURNAL_DIR`, set it in the same command. The script runs the checks again, bumps `package.json` and `package-lock.json`, dates the changelog and builds `dist/`. It can take several minutes.
- If the script warns that it left a file in `dist/` because a running app locks it, report that.

## 6. Report

- Give the change in one or two lines, the check results, the changelog lines you added (quoted), and on `main` the new version and the two files in `dist/`.
- Do not commit, tag or push. Name the next step for the user:
  - On a branch: commit, merge into `main`, then run `/finish` on `main`.
  - On `main`: commit `package.json`, `package-lock.json` and `README.md`. To publish, tag `v<version>` and push the tag.
