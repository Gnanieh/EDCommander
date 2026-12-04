// Release pipeline: checks, version bump, changelog, installer.
//
//   npm run release -- patch    fixes and small changes      0.2.0 -> 0.2.1
//   npm run release -- minor    new features                 0.2.1 -> 0.3.0
//   npm run release -- major    breaking changes             0.3.0 -> 1.0.0
//
// 1. Refuses to run if the README's "### Unreleased" changelog section has no entries.
// 2. Runs typecheck and tests (set $env:ED_JOURNAL_DIR to include the real-journal replay).
// 3. Bumps the version in package.json and package-lock.json (no git tag, no commit).
// 4. Turns "### Unreleased" into "### <version> (<date>)" and starts a fresh empty Unreleased.
// 5. Builds dist/ED-Commander-Setup-<version>.exe and dist/ED-Commander-Portable-<version>.exe.
// Committing stays with you. Pushing a v<version> tag publishes it (.github/workflows/release.yml).
import { execSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const readmePath = join(root, 'README.md')
const EMPTY = '_Nothing yet._'

const bump = process.argv[2]
if (!['patch', 'minor', 'major'].includes(bump)) {
  console.error('Usage: npm run release -- <patch|minor|major>')
  process.exit(1)
}

const run = (cmd) => {
  console.log(`\n> ${cmd}`)
  execSync(cmd, { cwd: root, stdio: 'inherit', shell: true })
}

// Split the README around the Unreleased section.
const readme = readFileSync(readmePath, 'utf8')
const eol = readme.includes('\r\n') ? '\r\n' : '\n'
const lines = readme.split(/\r?\n/)
const start = lines.findIndex((l) => /^### Unreleased\s*$/.test(l))
if (start < 0) {
  console.error('README.md has no "### Unreleased" heading under "## Changelog".')
  process.exit(1)
}
let end = start + 1
while (end < lines.length && !/^#{2,3} /.test(lines[end])) end++
const entries = lines.slice(start + 1, end).filter((l) => l.trim() && l.trim() !== EMPTY)
if (!entries.length) {
  console.error('Nothing under "### Unreleased" in README.md. Add a line for each change before releasing.')
  process.exit(1)
}

run('npm run typecheck')
run('npm test')
run(`npm version ${bump} --no-git-tag-version`)
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

const date = new Date().toISOString().slice(0, 10)
const next = [
  ...lines.slice(0, start),
  '### Unreleased',
  '',
  EMPTY,
  '',
  `### ${version} (${date})`,
  '',
  ...entries,
  '',
  ...lines.slice(end)
]
writeFileSync(readmePath, next.join(eol))
console.log(`\nREADME changelog: Unreleased -> ${version} (${date}), ${entries.length} entries`)

// Old installers would otherwise pile up next to the new ones.
const dist = join(root, 'dist')
// A running exe from dist/ is locked on Windows: leave it, clear the rest.
if (existsSync(dist)) {
  for (const f of readdirSync(dist)) {
    try {
      rmSync(join(dist, f), { recursive: true, force: true })
    } catch {
      console.warn(`  Left dist/${f} in place: it's in use (close the app running from dist/ to remove it).`)
    }
  }
}
run('npm run dist')

console.log(`\nReleased ${version}:`)
for (const f of [`ED-Commander-Setup-${version}.exe`, `ED-Commander-Portable-${version}.exe`]) {
  const p = join(dist, f)
  console.log(`  ${existsSync(p) ? 'ok     ' : 'MISSING'} dist/${f}`)
}
console.log('\nReview the changes, then commit package.json, package-lock.json and README.md.')
console.log(`To publish it to GitHub Releases (and the auto-updater), tag and push:\n  git tag v${version}\n  git push origin main v${version}`)
