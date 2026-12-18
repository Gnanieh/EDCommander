// Claude Code Stop hook: when src/, test/ or scripts/ has uncommitted changes, run typecheck and tests.
// A failure blocks the stop (exit 2) and gives Claude the output.
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd()
const input = JSON.parse(readFileSync(0, 'utf8') || '{}')

// Claude already continued once because of this hook: let it stop, so the hook can't loop.
if (input.stop_hook_active) process.exit(0)

// Skip when the tools can't load (no node_modules here or in a parent folder).
try {
  const req = createRequire(join(root, 'package.json'))
  req.resolve('typescript/package.json')
  req.resolve('vitest/package.json')
} catch {
  process.exit(0)
}

if (!execSync('git status --porcelain -- src test scripts', { cwd: root, encoding: 'utf8' }).trim()) process.exit(0)

try {
  execSync('npm run typecheck && npm test', { cwd: root, encoding: 'utf8', stdio: 'pipe' })
} catch (e) {
  const out = `${e.stdout ?? ''}${e.stderr ?? ''}`.trim()
  process.stderr.write(
    'Typecheck or tests fail. Fix them before you stop. If this failure is expected at this step, say so and stop.\n\n' +
      out.slice(-4000),
  )
  process.exit(2)
}
