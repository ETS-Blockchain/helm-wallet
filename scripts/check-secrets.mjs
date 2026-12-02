import { spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const image =
  'ghcr.io/gitleaks/gitleaks:v8.28.0@sha256:cdbb7c955abce02001a9f6c9f602fb195b7fadc1e812065883f695d1eeaba854'
const result = spawnSync(
  'docker',
  [
    'run',
    '--rm',
    '--network',
    'none',
    '-v',
    `${root}:/repo:ro`,
    '--workdir',
    '/repo',
    image,
    'detect',
    '--source',
    '/repo',
    '--config',
    '/repo/.gitleaks.toml',
    '--no-git',
    '--redact',
    '--exit-code',
    '1',
    '--log-level',
    'error',
  ],
  { stdio: 'inherit' },
)

if (result.error) {
  throw result.error
}
process.exitCode = result.status ?? 1
