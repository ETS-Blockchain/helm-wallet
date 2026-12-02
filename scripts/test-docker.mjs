import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const env = { ...process.env }
for (const key of Object.keys(env)) {
  if (
    key.startsWith('HELM_') ||
    key === 'WALLET_PORT' ||
    key.startsWith('COMPOSE_')
  ) {
    delete env[key]
  }
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    env,
    encoding: 'utf8',
    stdio: options.capture ? 'pipe' : 'inherit',
    timeout: options.timeout ?? 30 * 60_000,
  })
  if (result.error) {
    throw result.error
  }
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} exited with ${result.status}`)
  }
  return result
}

run('docker', ['info'], { capture: true })
run('docker', [
  'compose',
  '-f',
  'compose.yaml',
  '-f',
  'compose.dev.yaml',
  'build',
])

const tests = readdirSync(resolve(root, 'tests/docker'))
  .filter((name) => name.endsWith('.test.mjs'))
  .sort()
  .map((name) => resolve(root, 'tests/docker', name))

const result = spawnSync(
  process.execPath,
  ['--test', '--test-concurrency=1', ...tests],
  { cwd: root, env, stdio: 'inherit' },
)

if (result.error) {
  throw result.error
}
process.exitCode = result.status ?? 1
